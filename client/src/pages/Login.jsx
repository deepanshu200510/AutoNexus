import { useState } from "react";
import { Link, useLocation, useNavigate } from "react-router-dom";
import usePageStyles from "../hooks/usePageStyles";
import authCss from "../styles/pages/auth-base.css?inline";
import loginCss from "../styles/pages/login.css?inline";
import PasswordInput from "../components/PasswordInput";
import GoogleButton from "../components/GoogleButton";
import { useAuth } from "../context/AuthContext";

const PAGE_CSS = [authCss, loginCss];

export default function Login() {
    usePageStyles(PAGE_CSS, { bodyClass: "login-page" });
    const { login, loginWithGoogle } = useAuth();
    const navigate = useNavigate();
    const location = useLocation();
    const state = location.state || {};

    const [email, setEmail] = useState(state.email || "");
    const [password, setPassword] = useState("");
    const [remember, setRemember] = useState(false);
    const [message, setMessage] = useState(state.message ? { text: state.message, error: false } : null);
    const [busy, setBusy] = useState(false);

    // After a successful sign-in, <GuestOnly> sends the user to the right home page for their role.
    const onSubmit = async event => {
        event.preventDefault();
        setBusy(true);
        setMessage(null);
        try {
            await login(email.trim(), password, remember);
        } catch (err) {
            if (err.code === "EMAIL_NOT_VERIFIED") {
                navigate("/verify-email", { state: { email: err.data.email || email.trim(), message: "Your email isn't verified yet. We've sent you a new code." } });
                return;
            }
            setMessage({ text: err.message, error: true });
            setBusy(false);
        }
    };

    const onGoogle = async credential => {
        setMessage(null);
        try {
            await loginWithGoogle(credential);
        } catch (err) {
            setMessage({ text: err.message, error: true });
        }
    };

    return (
        <main className="auth-shell">
            <section className="login-visual" aria-label="AutoNexus introduction">
                <div className="auth-brand">
                    <span className="auth-brand-mark"><i className="fa-solid fa-caret-up" /></span>
                    AUTONEXUS
                </div>
                <div className="login-copy">
                    <span className="login-eyebrow">Welcome back</span>
                    <h1>Your vehicle, under control.</h1>
                    <p>Return to a more considered way of managing vehicle health, maintenance, documents and roadside assistance.</p>
                    <div className="login-points">
                        <span className="login-point">Vehicle Health</span>
                        <span className="login-point">Smart Maintenance</span>
                        <span className="login-point">Secure Records</span>
                    </div>
                </div>
            </section>

            <section className="login-form-panel">
                <form id="loginForm" onSubmit={onSubmit}>
                    <div className="login-form-header">
                        <span className="mini-label">Member access</span>
                        <h2>Sign in to AutoNexus</h2>
                        <p className="login-subtitle">Car owners, garages and admins all sign in here.</p>
                    </div>

                    {message && (
                        <div id="authMessage" className={`an-form-message${message.error ? " an-error" : ""}`} role={message.error ? "alert" : "status"}>
                            {message.text}
                        </div>
                    )}

                    <GoogleButton onCredential={onGoogle} text="signin_with" />
                    <div className="an-divider">or with email</div>

                    <div className="login-field">
                        <label htmlFor="loginEmail">Email address</label>
                        <div className="input-box">
                            <i className="fa fa-envelope" />
                            <input type="email" id="loginEmail" placeholder="you@example.com" autoComplete="email" required
                                value={email} onChange={e => setEmail(e.target.value)} />
                        </div>
                    </div>

                    <div className="login-field">
                        <label htmlFor="loginPassword">Password</label>
                        <PasswordInput id="loginPassword" variant="login" placeholder="Enter your password" autoComplete="current-password"
                            value={password} onChange={setPassword} />
                    </div>

                    <div className="login-options">
                        <label><input type="checkbox" id="remember" checked={remember} onChange={e => setRemember(e.target.checked)} /> Remember me</label>
                        <Link to="/forgot-password" state={{ email: email.trim() }}>Forgot password?</Link>
                    </div>

                    <button type="submit" disabled={busy}>
                        {busy ? "Signing in..." : <>Sign in <i className="fa-solid fa-arrow-right" /></>}
                    </button>

                    <p className="login-footer">New to AutoNexus? <Link to="/signup">Create an account</Link> · <Link to="/signup?role=mechanic">Register your garage</Link></p>
                </form>
            </section>
        </main>
    );
}
