import { useEffect, useState } from "react";
import { Navigate, useNavigate } from "react-router-dom";
import AuthShell from "../components/AuthShell";
import { api } from "../api/client";
import { homePathFor, useAuth } from "../context/AuthContext";
import { todayISO } from "../lib/format";

function Message({ message }) {
    if (!message) return null;
    return <div id="authMessage" className={`an-form-message${message.error ? " an-error" : ""}`} role={message.error ? "alert" : "status"}>{message.text}</div>;
}

/* ---------------- Complete profile (accounts missing phone/city/etc.) ---------------- */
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
        <AuthShell eyebrow={`Welcome, ${user.name.split(" ")[0]}`} title="Complete your profile" subtitle="We just need a few more details before you start."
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
