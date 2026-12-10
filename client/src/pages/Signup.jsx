import { useEffect, useRef, useState } from "react";
import { Link, useNavigate, useSearchParams } from "react-router-dom";
import usePageStyles from "../hooks/usePageStyles";
import authCss from "../styles/pages/auth-base.css?inline";
import signupCss from "../styles/pages/signup.css?inline";
import PasswordInput from "../components/PasswordInput";
import GoogleButton from "../components/GoogleButton";
import { api } from "../api/client";
import { useAuth } from "../context/AuthContext";
import { todayISO } from "../lib/format";

const PAGE_CSS = [authCss, signupCss];

const EMPTY = { name: "", phone: "", email: "", location: "", gender: "", dob: "", password: "", confirmPassword: "" };

export function validatePassword(password) {
    return password.length >= 8 && /[A-Za-z]/.test(password) && /\d/.test(password);
}

export default function Signup() {
    usePageStyles(PAGE_CSS, { bodyClass: "signup-page" });
    const { signup, loginWithGoogle } = useAuth();
    const navigate = useNavigate();
    const [params] = useSearchParams();
    const [role, setRole] = useState(params.get("role") === "mechanic" ? "mechanic" : "customer");
    const [form, setForm] = useState(EMPTY);
    const [message, setMessage] = useState(null);
    const [busy, setBusy] = useState(false);
    const [emailState, setEmailState] = useState({ status: "idle", text: "" }); // idle | checking | ok | bad
    const lastChecked = useRef("");

    const isMechanic = role === "mechanic";
    const set = key => event => setForm({ ...form, [key]: event.target.value });
    const setValue = key => value => setForm({ ...form, [key]: value });
    const fail = text => setMessage({ text, error: true });

    // Live "is this email real?" check (format, disposable inboxes, domain can receive mail).
    const checkEmail = async () => {
        const email = form.email.trim().toLowerCase();
        if (!email || email === lastChecked.current) return emailState.status !== "bad";
        lastChecked.current = email;
        setEmailState({ status: "checking", text: "Checking email…" });
        try {
            const res = await api("/auth/check-email", { method: "POST", body: { email } });
            setEmailState(res.ok ? { status: "ok", text: "Looks good — we'll send a code to confirm it's yours." } : { status: "bad", text: res.reason });
            return res.ok;
        } catch {
            setEmailState({ status: "idle", text: "" });
            return true;
        }
    };

    useEffect(() => {
        if (form.email.trim().toLowerCase() !== lastChecked.current) setEmailState({ status: "idle", text: "" });
    }, [form.email]);

    const onSubmit = async event => {
        event.preventDefault();
        const data = { ...form, role, name: form.name.trim(), phone: form.phone.trim(), email: form.email.trim().toLowerCase(), location: form.location.trim() };

        const required = isMechanic ? [data.name, data.phone, data.email] : [data.name, data.phone, data.email, data.location, data.gender, data.dob];
        if (required.some(v => !v)) return fail("Please complete all required fields.");
        if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(data.email)) return fail("Invalid email address.");
        if (!/^\+?[0-9\s-]{7,20}$/.test(data.phone)) return fail("Please enter a valid phone number.");
        if (!isMechanic && data.dob > todayISO()) return fail("Date of birth can't be in the future.");
        if (!validatePassword(data.password)) return fail("Password must be at least 8 characters and include a letter and a number.");
        if (data.password !== data.confirmPassword) return fail("Passwords do not match.");
        if (!(await checkEmail())) return fail(emailState.text || "Please use a real email address.");

        setBusy(true);
        setMessage(null);
        try {
            await signup(data);
            navigate("/verify-email", { state: { email: data.email, message: `We've sent a 6-digit code to ${data.email}.` } });
        } catch (err) {
            fail(err.message);
            setBusy(false);
        }
    };

    const onGoogle = async credential => {
        setMessage(null);
        try {
            await loginWithGoogle(credential, role);
        } catch (err) {
            fail(err.message);
        }
    };

    return (
        <main className="signup-shell">
            <section className="signup-visual" aria-label="AutoNexus introduction">
                <div className="signup-brand">
                    <span className="signup-brand-mark"><i className="fa-solid fa-caret-up" /></span>
                    <span>AUTONEXUS</span>
                </div>
                <div className="visual-topline">
                    <span className="status-dot" />
                    <span>{isMechanic ? "For garages & mechanics" : "Private vehicle intelligence"}</span>
                </div>
                <div className="signup-visual-copy">
                    <span className="signup-eyebrow">{isMechanic ? "Grow your garage" : "A smarter ownership experience"}</span>
                    {isMechanic
                        ? <h1>More customers.<br /><em>Less hassle.</em></h1>
                        : <h1>Everything your vehicle needs.<br /><em>One place.</em></h1>}
                    <p>{isMechanic
                        ? "List your garage, set your services, hours and how many customers you can take — and get booking requests and SOS calls from drivers nearby."
                        : "Join AutoNexus to bring vehicle health, maintenance, documents and assistance into one refined command centre."}</p>
                    <div className="visual-stat-row">
                        {isMechanic ? (
                            <>
                                <div><strong>01</strong><span>Register</span></div>
                                <div><strong>02</strong><span>Get approved</span></div>
                                <div><strong>03</strong><span>Take bookings</span></div>
                            </>
                        ) : (
                            <>
                                <div><strong>01</strong><span>Vehicle health</span></div>
                                <div><strong>02</strong><span>Maintenance</span></div>
                                <div><strong>03</strong><span>Assistance</span></div>
                            </>
                        )}
                    </div>
                </div>
                <div className="visual-footer">
                    <span>AUTONEXUS / YOUR VEHICLE, BETTER MANAGED</span>
                    <span className="visual-line" />
                </div>
            </section>

            <section className="signup-form-panel">
                <div className="form-panel-inner">
                    <div className="signup-form-header">
                        <span className="mini-label">New member</span>
                        <h2>{isMechanic ? "Register your garage" : "Create your account"}</h2>
                        <p>{isMechanic ? "Create your mechanic login first. Next you'll add your garage details for approval." : "Set up your AutoNexus profile. It takes less than two minutes."}</p>
                    </div>

                    <div className="an-role-switch" role="radiogroup" aria-label="Account type">
                        <button type="button" role="radio" aria-checked={!isMechanic} className={!isMechanic ? "active" : ""} onClick={() => setRole("customer")}>
                            <i className="fa-solid fa-car" /><span><strong>I own a vehicle</strong><small>Customer account</small></span>
                        </button>
                        <button type="button" role="radio" aria-checked={isMechanic} className={isMechanic ? "active" : ""} onClick={() => setRole("mechanic")}>
                            <i className="fa-solid fa-screwdriver-wrench" /><span><strong>I run a garage</strong><small>Mechanic account</small></span>
                        </button>
                    </div>

                    <div id="authMessage" className={`signup-message${message ? (message.error ? " an-error" : " an-success") : ""}`} aria-live="polite"
                        style={message ? {
                            margin: "10px 0", padding: "10px 12px", borderRadius: 8, fontSize: 13,
                            background: message.error ? "rgba(239,68,68,.12)" : "rgba(200,169,106,.14)",
                            color: message.error ? "#ef4444" : "inherit"
                        } : undefined}>
                        {message ? message.text : ""}
                    </div>

                    <GoogleButton onCredential={onGoogle} text="signup_with" width={360} />
                    <div className="an-divider">or sign up with email</div>

                    <form id="signupForm" noValidate onSubmit={onSubmit}>
                        <div className="form-section-heading">
                            <span>01</span>
                            <div><strong>{isMechanic ? "Your details" : "Personal details"}</strong><small>{isMechanic ? "Garage details come next" : "Tell us who you are"}</small></div>
                        </div>

                        <div className="signup-grid">
                            <div className="signup-field field-full">
                                <label htmlFor="name">Full name</label>
                                <div className="premium-input">
                                    <i className="fa-regular fa-user" />
                                    <input type="text" id="name" placeholder="Your full name" autoComplete="name" required maxLength={80} value={form.name} onChange={set("name")} />
                                </div>
                            </div>

                            <div className="signup-field">
                                <label htmlFor="phone">Contact number</label>
                                <div className="premium-input">
                                    <i className="fa-solid fa-phone" />
                                    <input type="tel" id="phone" placeholder="Your phone number" autoComplete="tel" required value={form.phone} onChange={set("phone")} />
                                </div>
                            </div>

                            <div className="signup-field">
                                <label htmlFor="email">Email address</label>
                                <div className="premium-input">
                                    <i className="fa-regular fa-envelope" />
                                    <input type="email" id="email" placeholder="you@example.com" autoComplete="email" required value={form.email} onChange={set("email")} onBlur={checkEmail} />
                                </div>
                                {emailState.text && (
                                    <small className={`an-field-hint ${emailState.status === "bad" ? "bad" : emailState.status === "ok" ? "good" : ""}`}>{emailState.text}</small>
                                )}
                            </div>

                            {!isMechanic && (
                                <>
                                    <div className="signup-field field-full">
                                        <label htmlFor="location">Location</label>
                                        <div className="premium-input">
                                            <i className="fa-solid fa-location-dot" />
                                            <input type="text" id="location" placeholder="City or current location" autoComplete="address-level2" required maxLength={120} value={form.location} onChange={set("location")} />
                                        </div>
                                    </div>

                                    <div className="signup-field">
                                        <label htmlFor="gender">Gender</label>
                                        <div className="premium-input select-input">
                                            <i className="fa-solid fa-venus-mars" />
                                            <select id="gender" required value={form.gender} onChange={set("gender")}>
                                                <option value="">Select</option>
                                                <option value="Male">Male</option>
                                                <option value="Female">Female</option>
                                                <option value="Other">Other</option>
                                                <option value="Prefer not to say">Prefer not to say</option>
                                            </select>
                                            <i className="fa-solid fa-chevron-down select-chevron" />
                                        </div>
                                    </div>

                                    <div className="signup-field">
                                        <label htmlFor="dob">Date of birth</label>
                                        <div className="premium-input">
                                            <i className="fa-regular fa-calendar" />
                                            <input type="date" id="dob" autoComplete="bday" required max={todayISO()} value={form.dob} onChange={set("dob")} />
                                        </div>
                                    </div>
                                </>
                            )}
                        </div>

                        <div className="form-section-heading password-heading">
                            <span>02</span>
                            <div><strong>Secure your account</strong><small>Choose a private password</small></div>
                        </div>

                        <div className="signup-grid">
                            <div className="signup-field">
                                <label htmlFor="password">Password</label>
                                <PasswordInput id="password" placeholder="Create a password" autoComplete="new-password" value={form.password} onChange={setValue("password")} />
                            </div>
                            <div className="signup-field">
                                <label htmlFor="confirmPassword">Confirm password</label>
                                <PasswordInput id="confirmPassword" placeholder="Repeat your password" autoComplete="new-password" value={form.confirmPassword} onChange={setValue("confirmPassword")} />
                            </div>
                        </div>

                        <div className="password-note">
                            <i className="fa-solid fa-shield-halved" />
                            <div><strong>Simple, secure access</strong><span>Use at least 8 characters with letters and numbers. We&apos;ll email you a code to confirm your address.</span></div>
                        </div>

                        <button className="create-account-btn" type="submit" disabled={busy}>
                            <span>{busy ? "Creating account..." : isMechanic ? "Continue to garage details" : "Create AutoNexus account"}</span>
                            <i className="fa-solid fa-arrow-right" />
                        </button>

                        <p className="signup-footer">Already have an account? <Link to="/login">Sign in</Link></p>
                    </form>
                </div>
            </section>
        </main>
    );
}
