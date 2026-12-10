import { useEffect, useState } from "react";
import { Link, Navigate, useLocation, useNavigate, useSearchParams } from "react-router-dom";
import AuthShell from "../components/AuthShell";
import OtpInput from "../components/OtpInput";
import PasswordInput from "../components/PasswordInput";
import { api } from "../api/client";
import { homePathFor, useAuth } from "../context/AuthContext";
import { todayISO } from "../lib/format";
import { validatePassword } from "./Signup";

function Message({ message }) {
    if (!message) return null;
    return <div id="authMessage" className={`an-form-message${message.error ? " an-error" : ""}`} role={message.error ? "alert" : "status"}>{message.text}</div>;
}

/* ---------------- Verify email (6-digit code) ---------------- */
export function VerifyEmail() {
    const location = useLocation();
    const navigate = useNavigate();
    const { loginWithToken } = useAuth();
    const email = (location.state && location.state.email) || "";
    const [code, setCode] = useState("");
    const [message, setMessage] = useState(location.state && location.state.message ? { text: location.state.message } : null);
    const [busy, setBusy] = useState(false);
    const [cooldown, setCooldown] = useState(60);

    useEffect(() => {
        if (cooldown <= 0) return undefined;
        const t = setTimeout(() => setCooldown(c => c - 1), 1000);
        return () => clearTimeout(t);
    }, [cooldown]);

    const verify = async value => {
        if (value.length !== 6 || busy) return;
        setBusy(true);
        setMessage(null);
        try {
            const data = await api("/auth/verify-email", { method: "POST", body: { email, code: value } });
            loginWithToken(data.token, data.user, true);
            navigate(homePathFor(data.user), { replace: true });
        } catch (err) {
            setMessage({ text: err.message, error: true });
            if (err.code === "ALREADY_VERIFIED") setTimeout(() => navigate("/login", { state: { email } }), 1200);
            setCode("");
            setBusy(false);
        }
    };

    const resend = async () => {
        setMessage(null);
        try {
            await api("/auth/resend-code", { method: "POST", body: { email } });
            setMessage({ text: "A new code is on its way. Check your inbox (and spam folder)." });
            setCooldown(60);
        } catch (err) {
            setMessage({ text: err.message, error: true });
            if (err.data && err.data.retryAfter) setCooldown(err.data.retryAfter);
        }
    };

    if (!email) return <Navigate to="/signup" replace />;

    return (
        <AuthShell eyebrow="Confirm it's you" title="Check your email" subtitle={<>Enter the 6-digit code we sent to <strong>{email}</strong>. It expires in 10 minutes.</>}
            visualTitle="One quick check." visualText="Confirming your email keeps fake accounts out and makes sure booking updates and password resets reach you.">
            <form onSubmit={e => { e.preventDefault(); verify(code); }}>
                <Message message={message} />
                <OtpInput value={code} onChange={v => { setCode(v); if (v.length === 6) verify(v); }} disabled={busy} />
                <button type="submit" disabled={busy || code.length !== 6}>{busy ? "Verifying..." : <>Verify email <i className="fa-solid fa-arrow-right" /></>}</button>
                <p className="login-footer">
                    Didn&apos;t get it?{" "}
                    <button type="button" className="an-link-btn" onClick={resend} disabled={cooldown > 0}>
                        {cooldown > 0 ? `Resend in ${cooldown}s` : "Resend code"}
                    </button>
                    {" · "}<Link to="/signup">Use a different email</Link>
                </p>
            </form>
        </AuthShell>
    );
}

/* ---------------- Forgot password ---------------- */
export function ForgotPassword() {
    const location = useLocation();
    const [email, setEmail] = useState((location.state && location.state.email) || "");
    const [message, setMessage] = useState(null);
    const [sent, setSent] = useState(false);
    const [busy, setBusy] = useState(false);

    const submit = async e => {
        e.preventDefault();
        setBusy(true);
        setMessage(null);
        try {
            const data = await api("/auth/forgot-password", { method: "POST", body: { email: email.trim() } });
            setMessage({ text: data.message });
            setSent(true);
        } catch (err) {
            setMessage({ text: err.message, error: true });
        } finally {
            setBusy(false);
        }
    };

    return (
        <AuthShell eyebrow="Account recovery" title="Forgot your password?" subtitle="Enter your account email and we'll send you a link to choose a new password."
            visualTitle="Back on the road in a minute." visualText="Reset links work once and expire after 15 minutes, so your account stays safe.">
            <form onSubmit={submit}>
                <Message message={message} />
                <div className="login-field">
                    <label htmlFor="forgotEmail">Email address</label>
                    <div className="input-box">
                        <i className="fa fa-envelope" />
                        <input id="forgotEmail" type="email" required placeholder="you@example.com" autoComplete="email" value={email} onChange={e => setEmail(e.target.value)} />
                    </div>
                </div>
                <button type="submit" disabled={busy}>{busy ? "Sending..." : sent ? "Send again" : <>Send reset link <i className="fa-solid fa-arrow-right" /></>}</button>
                <p className="login-footer"><Link to="/login">Back to sign in</Link></p>
            </form>
        </AuthShell>
    );
}

/* ---------------- Reset password (from the email link) ---------------- */
export function ResetPassword() {
    const [params] = useSearchParams();
    const navigate = useNavigate();
    const token = params.get("token") || "";
    const [password, setPassword] = useState("");
    const [confirm, setConfirm] = useState("");
    const [message, setMessage] = useState(token ? null : { text: "This reset link is incomplete. Request a new one.", error: true });
    const [busy, setBusy] = useState(false);

    const submit = async e => {
        e.preventDefault();
        if (!validatePassword(password)) return setMessage({ text: "Password must be at least 8 characters and include a letter and a number.", error: true });
        if (password !== confirm) return setMessage({ text: "Passwords do not match.", error: true });
        setBusy(true);
        try {
            const data = await api("/auth/reset-password", { method: "POST", body: { token, password, confirmPassword: confirm } });
            navigate("/login", { replace: true, state: { message: data.message } });
        } catch (err) {
            setMessage({ text: err.message, error: true });
            setBusy(false);
        }
    };

    return (
        <AuthShell eyebrow="Account recovery" title="Choose a new password" subtitle="For your security, you'll be signed out on every other device."
            visualTitle="Fresh start." visualText="Use at least 8 characters with letters and numbers.">
            <form onSubmit={submit}>
                <Message message={message} />
                <div className="login-field">
                    <label htmlFor="newPassword">New password</label>
                    <PasswordInput id="newPassword" variant="login" placeholder="New password" autoComplete="new-password" value={password} onChange={setPassword} />
                </div>
                <div className="login-field">
                    <label htmlFor="confirmNew">Confirm new password</label>
                    <PasswordInput id="confirmNew" variant="login" placeholder="Repeat new password" autoComplete="new-password" value={confirm} onChange={setConfirm} />
                </div>
                <button type="submit" disabled={busy || !token}>{busy ? "Saving..." : <>Update password <i className="fa-solid fa-arrow-right" /></>}</button>
                <p className="login-footer"><Link to="/forgot-password">Request a new link</Link> · <Link to="/login">Sign in</Link></p>
            </form>
        </AuthShell>
    );
}

/* ---------------- Complete profile (customers who signed up with Google) ---------------- */
export function CompleteProfile() {
    const { user, setUser, loading } = useAuth();
    const navigate = useNavigate();
    const [form, setForm] = useState({ phone: "", location: "", gender: "", dob: "" });
    const [message, setMessage] = useState(null);
    const [busy, setBusy] = useState(false);

    useEffect(() => {
        if (user) setForm({ phone: user.phone || "", location: user.location || "", gender: user.gender || "", dob: user.dob || "" });
    }, [user]);

    if (loading) return null;
    if (!user) return <Navigate to="/login" replace />;
    if (user.role !== "customer" || user.profileComplete) return <Navigate to={homePathFor(user)} replace />;

    const set = key => e => setForm({ ...form, [key]: e.target.value });
    const submit = async e => {
        e.preventDefault();
        if (!/^\+?[0-9\s-]{7,20}$/.test(form.phone.trim())) return setMessage({ text: "Please enter a valid phone number.", error: true });
        if (!form.location.trim() || !form.gender || !form.dob) return setMessage({ text: "Please fill in all the details.", error: true });
        setBusy(true);
        try {
            const data = await api("/auth/me", { method: "PUT", body: { ...form, completing: true } });
            setUser(data.user);
            navigate("/dashboard", { replace: true });
        } catch (err) {
            setMessage({ text: err.message, error: true });
            setBusy(false);
        }
    };

    return (
        <AuthShell eyebrow={`Welcome, ${user.name.split(" ")[0]}`} title="Complete your profile" subtitle="Google gave us your name and email. We just need a few more details."
            visualTitle="Almost there." visualText="Your phone helps garages and emergency contacts reach you. You can change these any time in My Profile.">
            <form onSubmit={submit}>
                <Message message={message} />
                <div className="login-field">
                    <label htmlFor="cpPhone">Phone number</label>
                    <div className="input-box"><i className="fa fa-phone" /><input id="cpPhone" type="tel" required placeholder="Your phone number" value={form.phone} onChange={set("phone")} /></div>
                </div>
                <div className="login-field">
                    <label htmlFor="cpCity">City</label>
                    <div className="input-box"><i className="fa fa-location-dot" /><input id="cpCity" type="text" required placeholder="City" value={form.location} onChange={set("location")} /></div>
                </div>
                <div className="login-field">
                    <label htmlFor="cpGender">Gender</label>
                    <div className="input-box"><i className="fa fa-venus-mars" />
                        <select id="cpGender" required value={form.gender} onChange={set("gender")}>
                            <option value="">Select</option><option>Male</option><option>Female</option><option>Other</option><option>Prefer not to say</option>
                        </select>
                    </div>
                </div>
                <div className="login-field">
                    <label htmlFor="cpDob">Date of birth</label>
                    <div className="input-box"><i className="fa fa-calendar" /><input id="cpDob" type="date" required max={todayISO()} value={form.dob} onChange={set("dob")} /></div>
                </div>
                <button type="submit" disabled={busy}>{busy ? "Saving..." : <>Continue to dashboard <i className="fa-solid fa-arrow-right" /></>}</button>
            </form>
        </AuthShell>
    );
}
