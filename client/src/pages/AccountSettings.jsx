import { useRef, useState } from "react";
import { Avatar, PortalHeader } from "../components/PortalLayout";
import { api } from "../api/client";
import { useAuth } from "../context/AuthContext";
import { useToast } from "../context/ToastContext";
import { useConfirm } from "../context/ConfirmContext";
import { useTheme } from "../context/ThemeContext";
import { formatDate } from "../lib/format";
import { validatePassword } from "./Signup";

/** Profile photo upload (Multer on the server). Shared by every area. */
export function useAvatarUpload() {
    const { setUser } = useAuth();
    const toast = useToast();
    const [busy, setBusy] = useState(false);
    const upload = async file => {
        if (!file) return;
        if (!/^image\/(jpeg|png|webp)$/.test(file.type)) return toast("Choose a JPG, PNG or WEBP image.", true);
        if (file.size > 3 * 1024 * 1024) return toast("That photo is over 3 MB. Pick a smaller one.", true);
        const form = new FormData();
        form.append("avatar", file);
        setBusy(true);
        try {
            const data = await api("/auth/me/avatar", { method: "POST", form });
            setUser(data.user);
            toast(data.message);
        } catch (err) {
            toast(err.message, true);
        } finally {
            setBusy(false);
        }
    };
    const remove = async () => {
        setBusy(true);
        try {
            const data = await api("/auth/me/avatar", { method: "DELETE" });
            setUser(data.user);
            toast(data.message);
        } catch (err) {
            toast(err.message, true);
        } finally {
            setBusy(false);
        }
    };
    return { upload, remove, busy };
}

function PhotoCard() {
    const { user } = useAuth();
    const confirm = useConfirm();
    const input = useRef(null);
    const { upload, remove, busy } = useAvatarUpload();
    return (
        <section className="pt-card">
            <div className="pt-card-head"><div><h2>Profile photo</h2><p>Shown in the top-right corner and to people you work with.</p></div></div>
            <div className="pt-photo-row">
                <Avatar user={user} className="pt-avatar xl" />
                <div className="pt-stack" style={{ gap: 10 }}>
                    <div className="pt-row">
                        <button type="button" className="pt-btn primary sm" disabled={busy} onClick={() => input.current.click()}><i className="fas fa-camera" /> {user.avatar ? "Change photo" : "Upload photo"}</button>
                        {user.avatar && <button type="button" className="pt-btn sm danger" disabled={busy}
                            onClick={async () => (await confirm({ title: "Remove your photo?", confirmText: "Remove", danger: true })) && remove()}>Remove</button>}
                    </div>
                    <span className="pt-help">JPG, PNG or WEBP, up to 3 MB.</span>
                </div>
                <input ref={input} type="file" accept="image/jpeg,image/png,image/webp" hidden onChange={e => { upload(e.target.files[0]); e.target.value = ""; }} />
            </div>
        </section>
    );
}

function DetailsCard() {
    const { user, setUser } = useAuth();
    const toast = useToast();
    const [form, setForm] = useState({ name: user.name || "", phone: user.phone || "", location: user.location || "" });
    const [busy, setBusy] = useState(false);
    const set = key => e => setForm(f => ({ ...f, [key]: e.target.value }));
    const dirty = form.name !== (user.name || "") || form.phone !== (user.phone || "") || form.location !== (user.location || "");
    const submit = async e => {
        e.preventDefault();
        setBusy(true);
        try {
            const data = await api("/auth/me", { method: "PUT", body: form });
            setUser(data.user);
            toast(data.message);
        } catch (err) {
            toast(err.message, true);
        } finally {
            setBusy(false);
        }
    };
    return (
        <form className="pt-card" onSubmit={submit}>
            <div className="pt-card-head"><div><h2>Your details</h2><p>Your name and contact number on AutoNexus.</p></div></div>
            <div className="pt-form-grid">
                <label className="pt-field full"><span>Full name</span><input required maxLength={80} value={form.name} onChange={set("name")} autoComplete="name" /></label>
                <label className="pt-field"><span>Phone</span><input type="tel" value={form.phone} onChange={set("phone")} autoComplete="tel" placeholder="e.g. 98765 43210" /></label>
                <label className="pt-field"><span>City</span><input maxLength={120} value={form.location} onChange={set("location")} placeholder="e.g. Chandigarh" /></label>
            </div>
            <div className="pt-row mt-2" style={{ justifyContent: "flex-end" }}>
                <button type="submit" className="pt-btn primary" disabled={busy || !dirty}><i className="fas fa-check" /> {busy ? "Saving…" : "Save details"}</button>
            </div>
        </form>
    );
}

function EmailCard() {
    const { user, setUser } = useAuth();
    const toast = useToast();
    const [open, setOpen] = useState(false);
    const [form, setForm] = useState({ email: "", password: "" });
    const [busy, setBusy] = useState(false);
    const submit = async e => {
        e.preventDefault();
        setBusy(true);
        try {
            const data = await api("/auth/me/email", { method: "PATCH", body: form });
            setUser(data.user);
            toast(data.message);
            setOpen(false);
            setForm({ email: "", password: "" });
        } catch (err) {
            toast(err.message, true);
        } finally {
            setBusy(false);
        }
    };
    return (
        <section className="pt-card">
            <div className="pt-card-head">
                <div><h2>Sign-in email</h2><p>{user.email}</p></div>
                {!open && <button type="button" className="pt-btn sm" onClick={() => setOpen(true)}>Change</button>}
            </div>
            {open && (
                <form className="pt-form-grid" onSubmit={submit}>
                    <label className="pt-field"><span>New email</span><input type="email" required autoComplete="email" value={form.email} onChange={e => setForm({ ...form, email: e.target.value })} /></label>
                    <label className="pt-field"><span>Current password</span><input type="password" required autoComplete="current-password" value={form.password} onChange={e => setForm({ ...form, password: e.target.value })} /></label>
                    <div className="pt-row full" style={{ justifyContent: "flex-end" }}>
                        <button type="button" className="pt-btn ghost" onClick={() => setOpen(false)}>Cancel</button>
                        <button type="submit" className="pt-btn primary" disabled={busy}>{busy ? "Saving…" : "Update email"}</button>
                    </div>
                </form>
            )}
        </section>
    );
}

function PasswordCard() {
    const toast = useToast();
    const [form, setForm] = useState({ currentPassword: "", newPassword: "", confirmPassword: "" });
    const [error, setError] = useState("");
    const [busy, setBusy] = useState(false);
    const set = key => e => setForm(f => ({ ...f, [key]: e.target.value }));
    const submit = async e => {
        e.preventDefault();
        setError("");
        if (!validatePassword(form.newPassword)) return setError("New password must be at least 8 characters and include a letter and a number.");
        if (form.newPassword !== form.confirmPassword) return setError("New passwords do not match.");
        if (form.newPassword === form.currentPassword) return setError("New password must be different from your current password.");
        setBusy(true);
        try {
            const data = await api("/auth/me/password", { method: "PUT", body: form });
            toast(data.message);
            setForm({ currentPassword: "", newPassword: "", confirmPassword: "" });
        } catch (err) {
            setError(err.message);
        } finally {
            setBusy(false);
        }
    };
    return (
        <form className="pt-card" onSubmit={submit}>
            <div className="pt-card-head"><div><h2>Password</h2><p>At least 8 characters with a letter and a number.</p></div></div>
            {error && <div className="pt-alert danger" role="alert" style={{ marginBottom: 14 }}><i className="fas fa-circle-exclamation" /><div>{error}</div></div>}
            <div className="pt-form-grid">
                <label className="pt-field full"><span>Current password</span><input type="password" required autoComplete="current-password" value={form.currentPassword} onChange={set("currentPassword")} /></label>
                <label className="pt-field"><span>New password</span><input type="password" required autoComplete="new-password" value={form.newPassword} onChange={set("newPassword")} /></label>
                <label className="pt-field"><span>Confirm new password</span><input type="password" required autoComplete="new-password" value={form.confirmPassword} onChange={set("confirmPassword")} /></label>
            </div>
            <div className="pt-row mt-2" style={{ justifyContent: "flex-end" }}>
                <button type="submit" className="pt-btn primary" disabled={busy}><i className="fas fa-lock" /> {busy ? "Saving…" : "Update password"}</button>
            </div>
        </form>
    );
}

function PreferencesCard() {
    const { user, setUser, logout } = useAuth();
    const { theme, toggleTheme } = useTheme();
    const toast = useToast();
    const confirm = useConfirm();
    const settings = user.settings || {};
    const toggle = async key => {
        try {
            const data = await api("/auth/me/settings", { method: "PATCH", body: { [key]: settings[key] === false } });
            setUser({ ...user, settings: data.settings });
        } catch (err) {
            toast(err.message, true);
        }
    };
    const doLogout = async () => {
        if (await confirm({ title: "Log out?", message: "You'll be signed out on this device.", confirmText: "Log out" })) logout();
    };
    return (
        <section className="pt-card">
            <div className="pt-card-head"><div><h2>Preferences</h2><p>How AutoNexus looks and keeps you posted.</p></div></div>
            <div className="pt-pref-list">
                <label className="pt-pref"><span><strong>Light mode</strong><small>Switch between the dark and light look</small></span>
                    <span className="pt-switch"><input type="checkbox" checked={theme === "light"} onChange={toggleTheme} /><span className="track" /></span></label>
                <label className="pt-pref"><span><strong>Email updates</strong><small>Important updates are also emailed to you</small></span>
                    <span className="pt-switch"><input type="checkbox" checked={settings.emailUpdates !== false} onChange={() => toggle("emailUpdates")} /><span className="track" /></span></label>
            </div>
            <div className="pt-account-meta">
                <span><i className="fas fa-shield-halved" /> {user.role === "admin" ? "Administrator" : user.role === "mechanic" ? "Mechanic partner" : "Customer"}</span>
                {user.createdAt && <span><i className="fas fa-calendar" /> Member since {formatDate(user.createdAt.slice(0, 10))}</span>}
            </div>
            <button type="button" className="pt-btn danger block mt-2" onClick={doLogout}><i className="fas fa-right-from-bracket" /> Log out</button>
        </section>
    );
}

/** Account settings for admins and mechanics (profile photo, details, email, password, preferences). */
export default function AccountSettings({ eyebrow = "Account" }) {
    return (
        <>
            <PortalHeader eyebrow={eyebrow} title="Account settings" subtitle="Your photo, name, sign-in email, password and preferences." />
            <div className="pt-grid main-side">
                <div className="pt-stack">
                    <DetailsCard />
                    <PasswordCard />
                </div>
                <div className="pt-stack">
                    <PhotoCard />
                    <EmailCard />
                    <PreferencesCard />
                </div>
            </div>
        </>
    );
}
