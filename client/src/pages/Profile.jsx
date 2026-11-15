import { useEffect, useRef, useState } from "react";
import { useNavigate } from "react-router-dom";
import usePageStyles from "../hooks/usePageStyles";
import profileCss from "../styles/pages/profile.css?inline";
import useApiData from "../hooks/useApiData";
import Modal from "../components/Modal";
import { NotificationBell, ProfileShortcut } from "../components/TopbarActions";
import { api, emitDataChanged } from "../api/client";
import { useAuth } from "../context/AuthContext";
import { useToast } from "../context/ToastContext";
import { useConfirm } from "../context/ConfirmContext";
import { requestNotificationPermission } from "../hooks/useReminderAlerts";
import { formatLongDate, initials, todayISO } from "../lib/format";
import { validatePassword } from "./Signup";
import { useAvatarUpload } from "./AccountSettings";

function EditProfileModal({ user, onClose, onSaved, onChangeEmail }) {
    const [form, setForm] = useState({
        name: user.name || "", phone: user.phone || "",
        location: user.location || "", dob: user.dob || "", gender: user.gender || "Prefer not to say"
    });
    const [error, setError] = useState("");
    const [busy, setBusy] = useState(false);
    const set = key => event => setForm(prev => ({ ...prev, [key]: event.target.value }));

    const submit = async event => {
        event.preventDefault();
        setBusy(true);
        setError("");
        try {
            const data = await api("/auth/me", { method: "PUT", body: form });
            onSaved(data.user);
        } catch (err) {
            setError(err.message);
        } finally {
            setBusy(false);
        }
    };

    return (
        <Modal open onClose={onClose} id="profileModal">
            <span className="section-label">ACCOUNT</span>
            <h2>Edit Profile</h2>
            <p className="modal-subtitle">Update your personal information.</p>
            <form id="profileForm" onSubmit={submit}>
                {error && <div className="an-form-message an-error" role="alert">{error}</div>}
                <div className="form-row">
                    <label>Full Name<input id="nameInput" type="text" required maxLength={80} value={form.name} onChange={set("name")} /></label>
                    <label>Phone Number<input id="phoneInput" type="tel" required value={form.phone} onChange={set("phone")} /></label>
                </div>
                <label>Email Address
                    <div className="an-input-with-action">
                        <input id="emailInput" type="email" value={user.email || ""} readOnly aria-readonly="true" />
                        <button type="button" className="outline-btn" onClick={onChangeEmail}>Change</button>
                    </div>
                </label>
                <div className="form-row">
                    <label>City<input id="cityInput" type="text" required maxLength={120} value={form.location} onChange={set("location")} /></label>
                    <label>Date of Birth<input id="dobInput" type="date" required max={todayISO()} value={form.dob} onChange={set("dob")} /></label>
                </div>
                <label>Gender
                    <select id="genderInput" value={form.gender} onChange={set("gender")}>
                        <option>Male</option>
                        <option>Female</option>
                        <option>Other</option>
                        <option>Prefer not to say</option>
                    </select>
                </label>
                <button className="save-btn" type="submit" disabled={busy}><i className="fas fa-check" /> {busy ? "Saving..." : "Save Changes"}</button>
            </form>
        </Modal>
    );
}

/** Change email: asks for the current password so nobody can hijack an unlocked session. */
function EmailChangeModal({ onClose, onSaved }) {
    const [email, setEmail] = useState("");
    const [password, setPassword] = useState("");
    const [error, setError] = useState("");
    const [busy, setBusy] = useState(false);

    const submit = async event => {
        event.preventDefault();
        setBusy(true);
        setError("");
        try {
            const data = await api("/auth/me/email", { method: "PATCH", body: { email, password } });
            onSaved(data.user);
        } catch (err) {
            setError(err.message);
            setBusy(false);
        }
    };

    return (
        <Modal open onClose={onClose} id="emailModal" contentClassName="modal-content small">
            <span className="section-label">ACCOUNT</span>
            <h2>Change Email</h2>
            <p className="modal-subtitle">You'll use the new email to sign in from now on.</p>
            <form onSubmit={submit}>
                {error && <div className="an-form-message an-error" role="alert">{error}</div>}
                <label>New email address<input type="email" required autoComplete="email" value={email} onChange={e => setEmail(e.target.value)} /></label>
                <label>Current password<input type="password" required autoComplete="current-password" value={password} onChange={e => setPassword(e.target.value)} /></label>
                <button className="save-btn" type="submit" disabled={busy}><i className="fas fa-check" /> {busy ? "Saving..." : "Update email"}</button>
            </form>
        </Modal>
    );
}

function PasswordModal({ hasPassword, onClose, onSaved }) {
    const [form, setForm] = useState({ currentPassword: "", newPassword: "", confirmPassword: "" });
    const [message, setMessage] = useState(null);
    const [busy, setBusy] = useState(false);
    const set = key => event => setForm(prev => ({ ...prev, [key]: event.target.value }));

    const submit = async event => {
        event.preventDefault();
        if (!validatePassword(form.newPassword)) return setMessage({ text: "New password must be at least 8 characters and include a letter and a number.", error: true });
        if (form.newPassword !== form.confirmPassword) return setMessage({ text: "New passwords do not match.", error: true });
        if (hasPassword && form.newPassword === form.currentPassword) return setMessage({ text: "New password must be different from your current password.", error: true });
        setBusy(true);
        try {
            const data = await api("/auth/me/password", { method: "PUT", body: form });
            setMessage({ text: data.message, error: false });
            if (data.user) onSaved(data.user);
            setTimeout(onClose, 900);
        } catch (err) {
            setMessage({ text: err.message, error: true });
        } finally {
            setBusy(false);
        }
    };

    return (
        <Modal open onClose={onClose} id="passwordModal" contentClassName="modal-content small">
            <span className="section-label">ACCOUNT</span>
            <h2>{hasPassword ? "Change Password" : "Set a Password"}</h2>
            <p className="modal-subtitle">{hasPassword ? "Choose a new password for your account." : "You signed up with Google. Add a password to also sign in with your email."}</p>
            <form id="passwordForm" onSubmit={submit}>
                <div id="passwordMessage">
                    {message && <div className={`an-form-message${message.error ? " an-error" : ""}`} role={message.error ? "alert" : "status"}>{message.text}</div>}
                </div>
                {hasPassword && <label>Current Password<input id="currentPasswordInput" type="password" autoComplete="current-password" required value={form.currentPassword} onChange={set("currentPassword")} /></label>}
                <label>New Password<input id="newPasswordInput" type="password" autoComplete="new-password" required value={form.newPassword} onChange={set("newPassword")} /></label>
                <label>Confirm New Password<input id="confirmNewPasswordInput" type="password" autoComplete="new-password" required value={form.confirmPassword} onChange={set("confirmPassword")} /></label>
                <button className="save-btn" type="submit" disabled={busy}><i className="fas fa-check" /> {busy ? "Saving..." : hasPassword ? "Update Password" : "Set Password"}</button>
            </form>
        </Modal>
    );
}

const ACTIVE = ["Requested", "TimeProposed", "Accepted", "OnTheWay", "InProgress"];
const formatMoneyShort = v => `₹${Number(v || 0).toLocaleString("en-IN")}`;

export default function Profile() {
    usePageStyles(profileCss);
    const navigate = useNavigate();
    const toast = useToast();
    const confirm = useConfirm();
    const { user, setUser, logout } = useAuth();
    const { data: bookingData } = useApiData("/bookings", { initial: { bookings: [] } });
    const { data: vehicleData } = useApiData("/vehicles", { initial: { vehicles: [] } });
    const { data: favoriteData } = useApiData("/mechanics/favorites", { initial: { favorites: [] } });
    const bookings = (bookingData && bookingData.bookings) || [];
    const vehicles = (vehicleData && vehicleData.vehicles) || [];
    const favorites = (favoriteData && favoriteData.favorites) || [];

    const [modal, setModal] = useState(null); // "profile" | "password" | "email"
    const [settings, setSettings] = useState(user.settings || { notifications: true, emailUpdates: true });

    useEffect(() => setSettings(user.settings || { notifications: true, emailUpdates: true }), [user.settings]);

    const completed = bookings.filter(b => b.status === "Completed").length;
    const activeCount = bookings.filter(b => ACTIVE.includes(b.status)).length;
    const toReview = bookings.filter(b => b.status === "Completed" && !b.rating).length;
    const memberSince = user.createdAt ? new Date(user.createdAt).getFullYear() : new Date().getFullYear();
    const photoInput = useRef(null);
    const photo = useAvatarUpload();
    const spent = bookings.filter(b => b.status === "Completed").reduce((sum, b) => sum + (b.amount || 0), 0);

    const toggleSetting = async key => {
        const next = !settings[key];
        if (key === "notifications" && next) {
            const permission = await requestNotificationPermission();
            if (permission === "denied") toast("Browser notifications are blocked for this site. Allow them in your browser settings to get reminder alerts.", true, 5000);
        }
        setSettings(prev => ({ ...prev, [key]: next }));
        try {
            const data = await api("/auth/me/settings", { method: "PATCH", body: { [key]: next } });
            setUser({ ...user, settings: data.settings });
        } catch (err) {
            setSettings(prev => ({ ...prev, [key]: !next }));
            toast(err.message, true);
        }
    };

    const removeFavorite = async favorite => {
        try {
            await api(`/mechanics/favorites/${encodeURIComponent(favorite.mechanicId)}`, { method: "DELETE" });
            toast(`${favorite.name} removed from favourites.`);
            emitDataChanged();
        } catch (err) {
            toast(err.message, true);
        }
    };

    const doLogout = async () => {
        if (!(await confirm({ title: "Log out?", message: "You'll be signed out of AutoNexus on this device.", confirmText: "Log out" }))) return;
        logout();
        navigate("/login", { replace: true });
    };

    const details = [
        ["fa-user", "Full Name", user.name || "—"],
        ["fa-envelope", "Email Address", user.email || "—"],
        ["fa-phone", "Phone Number", user.phone || "—"],
        ["fa-location-dot", "City", user.location || "—"],
        ["fa-calendar-days", "Date of Birth", formatLongDate(user.dob)],
        ["fa-venus-mars", "Gender", user.gender || "—"]
    ];

    return (
        <>
            <main className="dashboard">
                <header className="topbar">
                    <div className="welcome">
                        <span className="eyebrow">ACCOUNT</span>
                        <h1>My Profile</h1>
                        <p>Your personal details, profile photo and account settings.</p>
                    </div>
                    <div className="top-right">
                        <NotificationBell />
                        <ProfileShortcut />
                    </div>
                </header>

                <section className="profile-hero">
                    <div className="profile-main">
                        <div className="an-avatar-edit">
                            <div className="avatar-large" id="avatarLarge">{user.avatar ? <img src={user.avatar} alt="" referrerPolicy="no-referrer" /> : initials(user.name)}</div>
                            <button type="button" className="an-avatar-cam" title={user.avatar ? "Change photo" : "Upload a photo"} aria-label={user.avatar ? "Change profile photo" : "Upload profile photo"} disabled={photo.busy} onClick={() => photoInput.current.click()}>
                                <i className={`fas ${photo.busy ? "fa-spinner fa-spin" : "fa-camera"}`} />
                            </button>
                            <input ref={photoInput} id="avatarInput" type="file" accept="image/jpeg,image/png,image/webp" hidden onChange={e => { photo.upload(e.target.files[0]); e.target.value = ""; }} />
                        </div>
                        <div className="profile-heading">
                            <span className="section-label">VEHICLE OWNER</span>
                            <h2 id="heroName">{user.name || "User"}</h2>
                            <p id="heroEmail">{user.email || "—"}</p>
                            <div className="profile-badges">
                                {/* "Verified Account" was shown to everyone without any verification. */}
                                <span><i className="fas fa-circle-check" /> Active Account</span>
                                <span><i className="fas fa-calendar" /> Member since {memberSince}</span>
                            </div>
                            {user.avatar && <button type="button" className="an-link an-remove-photo" disabled={photo.busy} onClick={async () => (await confirm({ title: "Remove your photo?", confirmText: "Remove", danger: true })) && photo.remove()}>Remove photo</button>}
                        </div>
                    </div>
                    <button className="edit-profile-btn" id="editProfileBtn" type="button" onClick={() => setModal("profile")}>
                        <i className="fas fa-pen" /> Edit Profile
                    </button>
                </section>

                <section className="stats-grid">
                    <div className="stat-card">
                        <div className="stat-icon"><i className="fas fa-car" /></div>
                        <div><strong id="vehicleCount">{vehicles.length}</strong><span>Vehicles</span></div>
                    </div>
                    <button type="button" className="stat-card an-stat-link" onClick={() => navigate("/bookings")}>
                        <div className="stat-icon"><i className="fas fa-calendar-check" /></div>
                        <div><strong id="bookingCount">{activeCount}</strong><span>Active Bookings</span></div>
                    </button>
                    <div className="stat-card">
                        <div className="stat-icon"><i className="fas fa-screwdriver-wrench" /></div>
                        <div><strong id="serviceCount">{completed}</strong><span>Services Completed</span></div>
                    </div>
                    <button type="button" className="stat-card an-stat-link" onClick={() => navigate("/bookings")}>
                        <div className="stat-icon"><i className="fas fa-star" /></div>
                        <div><strong id="ratingCount">{toReview}</strong><span>Awaiting Your Review</span></div>
                    </button>
                </section>

                <section className="content-grid">
                    <div className="panel details-panel">
                        <div className="panel-header">
                            <div>
                                <span className="section-label">PERSONAL INFORMATION</span>
                                <h2>Profile Details</h2>
                            </div>
                            <i className="fas fa-id-card" />
                        </div>
                        <div className="details-grid">
                            {details.map(([icon, label, value]) => (
                                <div className="detail-item" key={label}>
                                    <div className="detail-icon"><i className={`fas ${icon}`} /></div>
                                    <div><span>{label}</span><strong>{value}</strong></div>
                                </div>
                            ))}
                        </div>
                    </div>

                    <div className="panel account-panel">
                        <div className="panel-header">
                            <div>
                                <span className="section-label">ACCOUNT</span>
                                <h2>Account Settings</h2>
                            </div>
                            <i className="fas fa-gear" />
                        </div>

                        <div className="setting-row">
                            <div className="setting-icon"><i className="fas fa-bell" /></div>
                            <div><strong>Notifications</strong><span>Service and reminder alerts</span></div>
                            <label className="switch">
                                <input id="notificationSwitch" type="checkbox" checked={settings.notifications !== false} onChange={() => toggleSetting("notifications")} aria-label="Notifications" />
                                <span />
                            </label>
                        </div>

                        <div className="setting-row">
                            <div className="setting-icon"><i className="fas fa-envelope" /></div>
                            <div><strong>Email Updates</strong><span>Booking and service updates</span></div>
                            <label className="switch">
                                <input id="emailSwitch" type="checkbox" checked={settings.emailUpdates !== false} onChange={() => toggleSetting("emailUpdates")} aria-label="Email updates" />
                                <span />
                            </label>
                        </div>

                        <div className="setting-row clickable" role="button" tabIndex={0}
                            onClick={() => navigate("/bookings")} onKeyDown={e => e.key === "Enter" && navigate("/bookings")}>
                            <div className="setting-icon"><i className="fas fa-calendar-check" /></div>
                            <div><strong>My Bookings</strong><span>{bookings.length} booking{bookings.length === 1 ? "" : "s"} · {formatMoneyShort(spent)} spent</span></div>
                            <i className="fas fa-chevron-right arrow" />
                        </div>

                        <div className="setting-row clickable" id="passwordSetting" role="button" tabIndex={0}
                            onClick={() => setModal("password")} onKeyDown={e => e.key === "Enter" && setModal("password")}>
                            <div className="setting-icon"><i className="fas fa-lock" /></div>
                            <div><strong>{user.hasPassword ? "Change Password" : "Set a Password"}</strong><span>{user.hasPassword ? "Update your account password" : "Also sign in with email + password"}</span></div>
                            <i className="fas fa-chevron-right arrow" />
                        </div>

                        <div className="setting-row clickable danger-row" id="logoutSetting" role="button" tabIndex={0}
                            onClick={doLogout} onKeyDown={e => e.key === "Enter" && doLogout()}>
                            <div className="setting-icon danger"><i className="fas fa-right-from-bracket" /></div>
                            <div><strong>Log Out</strong><span>Sign out from this device</span></div>
                            <i className="fas fa-chevron-right arrow" />
                        </div>
                    </div>
                </section>

                <section className="bottom-grid">
                    <div className="panel">
                        <div className="panel-header">
                            <div>
                                <span className="section-label">YOUR GARAGE</span>
                                <h2>My Vehicles</h2>
                            </div>
                            <button className="outline-btn" type="button" onClick={() => navigate("/vehicles")}>View All</button>
                        </div>
                        <div id="vehicleList" className="vehicle-list">
                            {vehicles.length ? vehicles.map(v => (
                                <div className="favorite-row" key={v.id}>
                                    <div className="favorite-avatar"><i className="fas fa-car" /></div>
                                    <div className="favorite-info"><strong>{v.name || "Vehicle"}</strong><span>{v.number || "—"}{v.active ? " · Active" : ""}</span></div>
                                </div>
                            )) : <div className="empty-state">No vehicles added yet.</div>}
                        </div>
                    </div>

                    <div className="panel">
                        <div className="panel-header">
                            <div>
                                <span className="section-label">PREFERENCES</span>
                                <h2>Favourite Garages</h2>
                            </div>
                            <button className="outline-btn" type="button" onClick={() => navigate("/mechanics")}>Find more</button>
                        </div>
                        <div id="favoriteList">
                            {favorites.length ? favorites.map(f => (
                                <div className="favorite-row" key={f.id}>
                                    <div className="favorite-avatar"><i className="fas fa-screwdriver-wrench" /></div>
                                    <div className="favorite-info">
                                        <strong>{f.name || "Garage"}</strong>
                                        <span>{!f.available ? "No longer available" : f.live ? `${f.live.label} · ${(f.services || []).join(", ")}` : f.address}</span>
                                    </div>
                                    <i className="fas fa-heart" title="Remove from favourites" role="button" tabIndex={0} aria-label={`Remove ${f.name} from favourites`}
                                        style={{ cursor: "pointer" }} onClick={() => removeFavorite(f)} onKeyDown={e => e.key === "Enter" && removeFavorite(f)} />
                                </div>
                            )) : <div className="empty-state">Your saved mechanics will appear here. Tap the heart on the Find Mechanics page to save one.</div>}
                        </div>
                    </div>
                </section>
            </main>

            {modal === "profile" && (
                <EditProfileModal user={user} onClose={() => setModal(null)} onChangeEmail={() => setModal("email")}
                    onSaved={updated => { setUser(updated); setModal(null); toast("Profile updated."); }} />
            )}
            {modal === "email" && <EmailChangeModal onClose={() => setModal(null)} onSaved={updated => { setUser(updated); setModal(null); toast("Email updated."); }} />}
            {modal === "password" && <PasswordModal hasPassword={user.hasPassword} onClose={() => setModal(null)} onSaved={setUser} />}
        </>
    );
}
