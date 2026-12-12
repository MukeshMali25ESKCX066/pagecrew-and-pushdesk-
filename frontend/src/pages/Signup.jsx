import { useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { useAuth } from "../auth-context";
import LegacyAuthLayout from "../components/LegacyAuthLayout";
import { register } from "../services/authService";
import "../Auth.css";

export default function Signup() {
  const navigate = useNavigate();
  const { acceptAuth } = useAuth();
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [phone, setPhone] = useState("");
  const [password, setPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [country, setCountry] = useState("");
  const [accountType, setAccountType] = useState("");
  const [company, setCompany] = useState("");
  const [termsAccepted, setTermsAccepted] = useState(false);
  const [error, setError] = useState("");
  const [submitting, setSubmitting] = useState(false);

  const handleSignup = async (event) => {
    event.preventDefault();
    setError("");
    if (password !== confirmPassword) {
      setError("Passwords do not match.");
      return;
    }
    setSubmitting(true);
    try {
      const result = await register({
        fullName: name.trim(),
        email: email.trim().toLowerCase(),
        phone: phone.trim(),
        password,
        country,
        accountType,
        company: company.trim(),
        termsAccepted
      });
      acceptAuth(result);
      navigate("/approval-pending", { replace: true });
    } catch (requestError) {
      setError(requestError.message);
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <LegacyAuthLayout variant="signup">
      <div className="legacy-auth-heading legacy-auth-heading--signup">
        <h1>Create your account</h1>
        <p>Start managing all your social pages from one place.</p>
      </div>
      <form onSubmit={handleSignup} className="legacy-auth-form legacy-auth-form--signup">
        <div className="legacy-auth-field">
          <label htmlFor="signup-name">Full name</label>
          <input
            id="signup-name"
            type="text"
            autoComplete="name"
            placeholder="Your full name"
            value={name}
            onChange={(event) => setName(event.target.value)}
            required
            maxLength={150}
          />
        </div>
        <div className="legacy-auth-field">
          <label htmlFor="signup-email">Email address</label>
          <input
            id="signup-email"
            type="email"
            autoComplete="email"
            placeholder="you@example.com"
            value={email}
            onChange={(event) => setEmail(event.target.value)}
            required
          />
        </div>
        <div className="legacy-auth-field">
          <label htmlFor="signup-phone">Mobile number</label>
          <input
            id="signup-phone"
            type="tel"
            autoComplete="tel"
            placeholder="+91 98765 43210"
            value={phone}
            onChange={(event) => setPhone(event.target.value)}
            maxLength={30}
          />
        </div>
        <div className="legacy-auth-field">
          <label htmlFor="signup-country">Country</label>
          <select
            id="signup-country"
            value={country}
            onChange={(event) => setCountry(event.target.value)}
            required
          >
            <option value="" disabled>Select country</option>
            <option value="IN">India</option>
            <option value="US">United States</option>
            <option value="GB">United Kingdom</option>
            <option value="CA">Canada</option>
            <option value="AU">Australia</option>
            <option value="OT">Other</option>
          </select>
        </div>
        <div className="legacy-auth-field">
          <label htmlFor="signup-password">Password</label>
          <input
            id="signup-password"
            type="password"
            autoComplete="new-password"
            placeholder="Create a strong password"
            value={password}
            onChange={(event) => setPassword(event.target.value)}
            required
            minLength={8}
          />
          <small className="legacy-auth-password-hint">
            8+ characters · uppercase · lowercase · number · special character
          </small>
        </div>
        <div className="legacy-auth-field">
          <label htmlFor="signup-confirm-password">Confirm password</label>
          <input
            id="signup-confirm-password"
            type="password"
            autoComplete="new-password"
            placeholder="Confirm your password"
            value={confirmPassword}
            onChange={(event) => setConfirmPassword(event.target.value)}
            required
            minLength={8}
          />
        </div>
        <div className="legacy-auth-field">
          <label htmlFor="signup-account-type">Account type</label>
          <select
            id="signup-account-type"
            value={accountType}
            onChange={(event) => setAccountType(event.target.value)}
            required
          >
            <option value="" disabled>Select account type</option>
            <option value="creator">Creator</option>
            <option value="business">Business</option>
            <option value="manager">Social Media Manager</option>
            <option value="agency">Agency</option>
          </select>
        </div>
        <div className="legacy-auth-field">
          <label htmlFor="signup-company">Company / brand name</label>
          <input
            id="signup-company"
            type="text"
            autoComplete="organization"
            placeholder="Your company or brand"
            value={company}
            onChange={(event) => setCompany(event.target.value)}
            maxLength={150}
          />
        </div>
        <label className="legacy-auth-terms">
          <input
            type="checkbox"
            checked={termsAccepted}
            onChange={(event) => setTermsAccepted(event.target.checked)}
            required
          />
          <span>
            I agree to the Terms of Service and <a href="/privacy.html">Privacy Policy</a>.
          </span>
        </label>
        {error && <p className="legacy-auth-error" role="alert">{error}</p>}
        <button type="submit" className="legacy-auth-submit" disabled={submitting}>
          {submitting ? "Creating account…" : "Create My PageCrew Account"}
        </button>
      </form>
      <p className="legacy-auth-switch">
        Already have an account? <Link to="/login">Login here</Link>
      </p>
      <p className="legacy-auth-helper">New accounts require super admin approval.</p>
    </LegacyAuthLayout>
  );
}
