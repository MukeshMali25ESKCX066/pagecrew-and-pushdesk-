"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");

const dataDirectory = fs.mkdtempSync(path.join(os.tmpdir(), "pagecrew-facebook-oauth-"));
process.env.DATABASE_URL = "";
process.env.PAGECREW_DATA_DIR = dataDirectory;
process.env.HOME = dataDirectory;
process.env.ENCRYPTION_KEY = "facebook-oauth-test-encryption-key";
process.env.SUPER_ADMIN_EMAIL = "facebook-oauth-admin@example.test";
process.env.SUPER_ADMIN_PASSWORD = "FacebookOauthAdmin!123";
process.env.FRONTEND_URL = "https://configured.example.test";
process.env.META_APP_ID = "facebook-oauth-test-app";
process.env.META_APP_SECRET = "facebook-oauth-test-secret";
process.env.META_REDIRECT_URI = "https://callback.example.test/api/auth/facebook/callback";

const express = require("express");
const initialExitHandlers = new Set(process.listeners("exit"));
const authRouter = require("../dist/routes/auth.js").default;
for (const listener of process.listeners("exit")) {
    if (!initialExitHandlers.has(listener)) process.removeListener("exit", listener);
}
const app = express();
app.use(express.json());
app.use("/api/auth", authRouter);
const server = app.listen(0, "127.0.0.1");
const nativeFetch = global.fetch;

function getCookies(response) {
    return response.headers.getSetCookie()
        .map(cookie => cookie.split(";")[0])
        .join("; ");
}

test("Facebook OAuth completes on the initiating origin and preserves its session", async t => {
    if (!server.listening) await new Promise(resolve => server.once("listening", resolve));
    t.after(async () => {
        await new Promise(resolve => server.close(resolve));
        fs.rmSync(dataDirectory, { recursive: true, force: true });
    });

    const baseUrl = `http://127.0.0.1:${server.address().port}/api/auth`;
    const user = {
        fullName: "OAuth Test User",
        email: `facebook-oauth-${Date.now()}@example.test`,
        password: "OAuthUser!12345",
        country: "US",
        accountType: "creator",
        termsAccepted: true
    };
    const registration = await nativeFetch(`${baseUrl}/register`, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify(user)
    });
    assert.equal(registration.status, 201);

    const adminLogin = await nativeFetch(`${baseUrl}/admin/login`, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
            email: process.env.SUPER_ADMIN_EMAIL,
            password: process.env.SUPER_ADMIN_PASSWORD
        })
    });
    assert.equal(adminLogin.status, 200);

    const approval = await nativeFetch(`${baseUrl}/admin/approve-user`, {
        method: "POST",
        headers: {
            "content-type": "application/json",
            cookie: getCookies(adminLogin)
        },
        body: JSON.stringify({ userId: (await registration.json()).user.id })
    });
    assert.equal(approval.status, 200);

    const login = await nativeFetch(`${baseUrl}/login`, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ email: user.email, password: user.password })
    });
    assert.equal(login.status, 200);
    const userCookies = getCookies(login);

    const facebookStart = await nativeFetch(`${baseUrl}/facebook`, {
        headers: {
            cookie: userCookies,
            referer: "http://127.0.0.1:5173/legacy"
        },
        redirect: "manual"
    });
    assert.equal(facebookStart.status, 302);
    const authorizationUrl = new URL(facebookStart.headers.get("location"));
    const state = authorizationUrl.searchParams.get("state");
    assert.ok(state);

    global.fetch = async input => {
        const requestUrl = new URL(typeof input === "string" ? input : input.url);
        if (requestUrl.pathname.endsWith("/oauth/access_token")) {
            const accessToken = requestUrl.searchParams.has("grant_type")
                ? "long-lived-test-token"
                : "short-lived-test-token";
            return new Response(JSON.stringify({ access_token: accessToken }), {
                status: 200,
                headers: { "content-type": "application/json" }
            });
        }
        if (requestUrl.pathname.endsWith("/v23.0/me")) {
            return new Response(JSON.stringify({
                id: "facebook-test-account",
                name: "OAuth Test Page",
                picture: { data: { url: "https://example.test/avatar.png" } }
            }), {
                status: 200,
                headers: { "content-type": "application/json" }
            });
        }
        throw new Error("Unexpected mocked Facebook request.");
    };

    try {
        const callback = await nativeFetch(
            `${baseUrl}/facebook/callback?code=test-code&state=${encodeURIComponent(state)}`,
            { redirect: "manual" }
        );
        assert.equal(callback.status, 302);
        const completionUrl = new URL(callback.headers.get("location"));
        assert.equal(completionUrl.origin, "http://127.0.0.1:5173");
        assert.equal(completionUrl.pathname, "/api/auth/facebook/complete");
        assert.equal(completionUrl.searchParams.get("state"), state);

        const completionPath = `${baseUrl}/facebook/complete?state=${encodeURIComponent(state)}`;
        const withoutSession = await nativeFetch(completionPath, { redirect: "manual" });
        assert.equal(withoutSession.status, 302);
        assert.match(withoutSession.headers.get("location"), /\/login\?connected=facebook&error=invalid_state$/);

        const completion = await nativeFetch(completionPath, {
            headers: { cookie: userCookies },
            redirect: "manual"
        });
        assert.equal(completion.status, 302);
        const dashboardUrl = new URL(completion.headers.get("location"));
        assert.equal(dashboardUrl.origin, "http://127.0.0.1:5173");
        assert.equal(dashboardUrl.pathname, "/legacy");
        assert.equal(dashboardUrl.searchParams.get("connected"), "facebook");
        assert.equal(dashboardUrl.hash, "#dashboard");

        const currentUser = await nativeFetch(`${baseUrl}/me`, {
            headers: { cookie: userCookies }
        });
        assert.equal(currentUser.status, 200);
        const session = await currentUser.json();
        assert.equal(session.authenticated, true);
        assert.equal(session.connected, true);
        assert.equal(session.name, "OAuth Test Page");

        const untrustedRefererStart = await nativeFetch(`${baseUrl}/facebook`, {
            headers: {
                cookie: userCookies,
                referer: "https://attacker.example/connect"
            },
            redirect: "manual"
        });
        const untrustedState = new URL(untrustedRefererStart.headers.get("location"))
            .searchParams.get("state");
        const deniedCallback = await nativeFetch(
            `${baseUrl}/facebook/callback?error=access_denied&state=${encodeURIComponent(untrustedState)}`,
            { redirect: "manual" }
        );
        const safeCompletionUrl = new URL(deniedCallback.headers.get("location"));
        assert.equal(safeCompletionUrl.origin, "https://configured.example.test");
        assert.equal(safeCompletionUrl.pathname, "/api/auth/facebook/complete");

        const deniedCompletion = await nativeFetch(
            `${baseUrl}/facebook/complete?state=${encodeURIComponent(untrustedState)}`,
            {
                headers: { cookie: userCookies },
                redirect: "manual"
            }
        );
        const deniedDashboardUrl = new URL(deniedCompletion.headers.get("location"));
        assert.equal(deniedDashboardUrl.origin, "https://configured.example.test");
        assert.equal(deniedDashboardUrl.pathname, "/legacy");
        assert.equal(deniedDashboardUrl.searchParams.get("error"), "access_denied");
        assert.equal(deniedDashboardUrl.hash, "#dashboard");
    }
    finally {
        global.fetch = nativeFetch;
    }
});
