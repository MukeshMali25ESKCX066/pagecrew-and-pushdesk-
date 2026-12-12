"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");

const dataDirectory = fs.mkdtempSync(path.join(os.tmpdir(), "pagecrew-auth-session-"));
process.env.DATABASE_URL = "postgres://session-test";
process.env.PAGECREW_DATA_DIR = dataDirectory;
process.env.HOME = dataDirectory;
process.env.ENCRYPTION_KEY = "auth-session-test-encryption-key";
process.env.SUPER_ADMIN_EMAIL = "session-admin@example.test";
process.env.SUPER_ADMIN_PASSWORD = "SessionAdmin!123";

const sharedDatabase = { users: new Map(), sessions: new Map() };
const neonModulePath = require.resolve("@neondatabase/serverless");
const originalNeonModule = require.cache[neonModulePath];

class SharedDatabasePool {
    async query(sql, params = []) {
        const query = sql.replace(/\s+/g, " ").trim().toLowerCase();
        if (query.startsWith("select id from users where email =")) {
            const user = [...sharedDatabase.users.values()].find(candidate => candidate.email === params[0]);
            return { rows: user ? [{ id: user.id }] : [] };
        }
        if (query.startsWith("insert into users")) {
            const [id, name, email, password_hash, role, status, is_approved] = params;
            sharedDatabase.users.set(id, { id, name, email, password_hash, role, status, is_approved });
            return { rows: [] };
        }
        if (query.includes("from users where email =")) {
            const user = [...sharedDatabase.users.values()].find(candidate => candidate.email === params[0]);
            return { rows: user ? [user] : [] };
        }
        if (query.includes("from users where id =")) {
            const user = sharedDatabase.users.get(params[0]);
            return { rows: user ? [user] : [] };
        }
        if (query.startsWith("insert into pagecrew_auth_sessions")) {
            const [session_hash, user_ids, active_user_id, admin_mfa_verified, expires_at] = params;
            sharedDatabase.sessions.set(session_hash, {
                user_ids: JSON.parse(user_ids),
                active_user_id,
                admin_mfa_verified,
                expires_at: new Date(expires_at)
            });
            return { rows: [] };
        }
        if (query.startsWith("select user_ids, active_user_id, admin_mfa_verified from pagecrew_auth_sessions")) {
            const session = sharedDatabase.sessions.get(params[0]);
            return {
                rows: session && session.expires_at > new Date()
                    ? [session]
                    : []
            };
        }
        if (query.startsWith("delete from pagecrew_auth_sessions where session_hash =")) {
            sharedDatabase.sessions.delete(params[0]);
            return { rows: [] };
        }
        if (query.startsWith("select value from app_settings")) {
            return { rows: [] };
        }
        return { rows: [] };
    }
}

require.cache[neonModulePath] = {
    id: neonModulePath,
    filename: neonModulePath,
    loaded: true,
    exports: { neonConfig: {}, Pool: SharedDatabasePool }
};

const express = require("express");
const authModulePath = require.resolve("../dist/routes/auth.js");

function loadAuthRouter() {
    delete require.cache[authModulePath];
    const listenersBeforeLoad = new Set(process.listeners("exit"));
    const router = require(authModulePath).default;
    for (const listener of process.listeners("exit")) {
        if (!listenersBeforeLoad.has(listener)) process.removeListener("exit", listener);
    }
    return router;
}

function createServer(router) {
    const app = express();
    app.use(express.json());
    app.use("/api/auth", router);
    return app.listen(0, "127.0.0.1");
}

function getCookies(response) {
    return response.headers.getSetCookie()
        .map(cookie => cookie.split(";")[0])
        .join("; ");
}

test("authenticated sessions are available across backend instances and revoked on logout", async t => {
    const firstServer = createServer(loadAuthRouter());
    t.after(async () => {
        await new Promise(resolve => firstServer.close(resolve));
        if (originalNeonModule) require.cache[neonModulePath] = originalNeonModule;
        else delete require.cache[neonModulePath];
        delete require.cache[authModulePath];
        fs.rmSync(dataDirectory, { recursive: true, force: true });
    });

    await new Promise(resolve => firstServer.once("listening", resolve));
    for (let attempt = 0; attempt < 50 && !sharedDatabase.users.size; attempt += 1) {
        await new Promise(resolve => setTimeout(resolve, 10));
    }
    assert.equal(sharedDatabase.users.size, 1, "database initialization creates the configured admin");

    const baseUrl = `http://127.0.0.1:${firstServer.address().port}/api/auth`;
    const login = await fetch(`${baseUrl}/admin/login`, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
            email: process.env.SUPER_ADMIN_EMAIL,
            password: process.env.SUPER_ADMIN_PASSWORD
        })
    });
    assert.equal(login.status, 200);
    const cookies = getCookies(login);
    assert.equal(sharedDatabase.sessions.size, 1);
    assert.equal([...sharedDatabase.sessions.keys()][0].length, 64, "database stores only the session hash");

    const secondServer = createServer(loadAuthRouter());
    await new Promise(resolve => secondServer.once("listening", resolve));
    try {
        const session = await fetch(`http://127.0.0.1:${secondServer.address().port}/api/auth/me`, {
            headers: { cookie: cookies }
        });
        assert.equal(session.status, 200);
        assert.equal((await session.json()).authenticated, true);

        const protectedWorkspace = await fetch(`http://127.0.0.1:${secondServer.address().port}/api/auth/active`, {
            method: "POST",
            headers: { "content-type": "application/json", cookie: cookies },
            body: JSON.stringify({ accountId: "missing-account" })
        });
        assert.equal(protectedWorkspace.status, 404, "the second instance recognizes the approved session");

        const logout = await fetch(`http://127.0.0.1:${secondServer.address().port}/api/auth/logout`, {
            method: "POST",
            headers: { cookie: cookies }
        });
        assert.equal(logout.status, 200);
        assert.equal(sharedDatabase.sessions.size, 0);

        const afterLogout = await fetch(`http://127.0.0.1:${secondServer.address().port}/api/auth/me`, {
            headers: { cookie: cookies }
        });
        assert.equal(afterLogout.status, 401);
    }
    finally {
        await new Promise(resolve => secondServer.close(resolve));
    }
});
