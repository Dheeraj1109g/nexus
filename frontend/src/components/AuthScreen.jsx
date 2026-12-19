import GoogleButton from "../GoogleButton";
import { API } from "../api";
import { ArrowRightIcon, SparkleIcon, SunMoonIcon } from "./Icons";

export default function AuthScreen({
  theme,
  onToggleTheme,
  view,
  onToggleView,
  email,
  onEmailChange,
  password,
  onPasswordChange,
  displayName,
  onDisplayNameChange,
  authError,
  onSubmit,
  onGoogleSuccess,
}) {
  return (
    <div className="nx-auth-wrap">
      <div className="nx-bezel-shell nx-animate-in">
        <form onSubmit={onSubmit} className="nx-auth-card">
          <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between" }}>
            <span className="nx-brand-badge">
              <span className="nx-brand-mark">
                <SparkleIcon size={16} />
              </span>
              Nexus
            </span>
            <button type="button" className="nx-pill-btn" onClick={onToggleTheme}>
              <SunMoonIcon dark={theme === "dark"} size={14} />
              {theme === "light" ? "Dark" : "Light"}
            </button>
          </div>
          <div>
            <h2 style={{ margin: "4px 0 4px", fontSize: 22, letterSpacing: "-0.02em" }}>
              {view === "login" ? "Welcome back" : "Create your account"}
            </h2>
            <p style={{ margin: 0, fontSize: 13.5, color: "var(--muted)" }}>
              {view === "login"
                ? "Sign in to your workspaces, tasks, and notes."
                : "Get started with your team in seconds."}
            </p>
          </div>
          {view === "register" && (
            <input
              className="nx-input"
              placeholder="Full name"
              value={displayName}
              onChange={(e) => onDisplayNameChange(e.target.value)}
              required
            />
          )}
          <input
            className="nx-input"
            type="email"
            placeholder="Email address"
            value={email}
            onChange={(e) => onEmailChange(e.target.value)}
            required
          />
          <input
            className="nx-input"
            type="password"
            placeholder="Password"
            value={password}
            onChange={(e) => onPasswordChange(e.target.value)}
            required
          />
          {authError && (
            <div
              style={{
                background: "var(--danger-soft)",
                color: "var(--danger)",
                padding: "8px 12px",
                borderRadius: 10,
                fontSize: 13,
                fontWeight: 500,
              }}
            >
              {authError}
            </div>
          )}
          <button className="nx-btn" style={{ width: "100%", padding: "11px 18px" }}>
            {view === "login" ? "Log in" : "Create account"}
            <ArrowRightIcon size={15} />
          </button>
          <div style={{ display: "flex", justifyContent: "center" }}>
            <GoogleButton api={API} onSuccess={onGoogleSuccess} />
          </div>
          <div style={{ textAlign: "center", fontSize: 13, color: "var(--muted)" }}>
            <button type="button" className="nx-link-btn" onClick={onToggleView}>
              {view === "login" ? "Need an account? Sign up" : "Already have an account? Log in"}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
