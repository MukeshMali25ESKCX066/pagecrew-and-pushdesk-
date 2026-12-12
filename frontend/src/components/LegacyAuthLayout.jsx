import { Link } from "react-router-dom";
import BrandLogo from "./BrandLogo";

export default function LegacyAuthLayout({ children, variant = "login" }) {
  const isSignup = variant === "signup";

  return (
    <main className={`legacy-auth-page${isSignup ? " legacy-auth-page--signup" : ""}`}>
      <div className={`legacy-auth-shell legacy-auth-shell--${variant}`}>
        <aside className="legacy-auth-brand">
          <Link to="/" className="legacy-auth-brand-link" aria-label="PageCrew home">
            <BrandLogo />
          </Link>
          <div className="legacy-auth-brand-copy">
            <h2>
              One Click.
              <br />
              <span>Every Page.</span>
            </h2>
            <p>
              Manage, publish and schedule your social media content from one
              powerful workspace.
            </p>
            <ul className="legacy-auth-features" aria-label="PageCrew features">
              <li>Multi-Page</li>
              <li>Smart Scheduling</li>
              <li>Insights</li>
            </ul>
          </div>
          <p className="legacy-auth-copyright">
            © 2026 PageCrew
          </p>
        </aside>
        <section className="legacy-auth-panel">{children}</section>
      </div>
    </main>
  );
}
