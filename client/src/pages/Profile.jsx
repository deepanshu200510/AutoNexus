import { useEffect, useMemo, useState } from "react";
import { useNavigate } from "react-router-dom";
import usePageStyles from "../hooks/usePageStyles";
import profileCss from "../styles/pages/profile.css?inline";
import useApiData from "../hooks/useApiData";
import Modal from "../components/Modal";
import OtpInput from "../components/OtpInput";
import { StatusBadge, STATUS_LABELS } from "../components/PortalLayout";
import { NotificationBell } from "../components/TopbarActions";
import { api, emitDataChanged } from "../api/client";
import { useAuth } from "../context/AuthContext";
import { useToast } from "../context/ToastContext";
import { useConfirm } from "../context/ConfirmContext";
import { requestNotificationPermission } from "../hooks/useReminderAlerts";
import { formatDate, formatLongDate, formatMoney, formatTime, initials, todayISO } from "../lib/format";
import { validatePassword } from "./Signup";
import { Countdown, priceRange, requestedWindow, Timeline } from "./mechanic/shared";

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
                        {user.hasGoogle
                            ? <small title="Signed in with Google"><i className="fab fa-google" /> Google</small>
                            : <button type="button" className="outline-btn" onClick={onChangeEmail}>Change</button>}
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

/** Changing email needs a code sent to the NEW address, so typos can't lock you out. */
function EmailChangeModal({ onClose, onSaved }) {
    const [email, setEmail] = useState("");
    const [code, setCode] = useState("");
    const [sentTo, setSentTo] = useState("");
    const [message, setMessage] = useState(null);
    const [busy, setBusy] = useState(false);

    const send = async event => {
        event.preventDefault();
        setBusy(true);
        setMessage(null);
        try {
            const data = await api("/auth/me/email", { method: "POST", body: { email } });
            setSentTo(email.trim().toLowerCase());
            setMessage({ text: data.message });
        } catch (err) {
            setMessage({ text: err.message, error: true });
        } finally {
            setBusy(false);
        }
    };

    const confirm = async event => {
        event.preventDefault();
        setBusy(true);
        try {
            const data = await api("/auth/me/email/confirm", { method: "POST", body: { code } });
            onSaved(data.user);
        } catch (err) {
            setMessage({ text: err.message, error: true });
        } finally {
            setBusy(false);
        }
    };

    return (
        <Modal open onClose={onClose} id="emailModal" contentClassName="modal-content small">
            <span className="section-label">ACCOUNT</span>
            <h2>Change Email</h2>
            <p className="modal-subtitle">{sentTo ? `Enter the 6-digit code we sent to ${sentTo}.` : "We'll send a code to the new address to make sure it's yours."}</p>
            {message && <div className={`an-form-message${message.error ? " an-error" : ""}`} role={message.error ? "alert" : "status"}>{message.text}</div>}
            {!sentTo ? (
                <form onSubmit={send}>
                    <label>New email address<input type="email" required autoComplete="email" value={email} onChange={e => setEmail(e.target.value)} /></label>
                    <button className="save-btn" type="submit" disabled={busy}><i className="fas fa-paper-plane" /> {busy ? "Sending..." : "Send code"}</button>
                </form>
            ) : (
                <form onSubmit={confirm}>
                    <OtpInput value={code} onChange={setCode} disabled={busy} />
                    <button className="save-btn" type="submit" disabled={busy || code.length !== 6}><i className="fas fa-check" /> {busy ? "Checking..." : "Confirm new email"}</button>
                    <button className="outline-btn an-link-btn" type="button" onClick={() => { setSentTo(""); setCode(""); setMessage(null); }}>Use a different email</button>
                </form>
            )}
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

const FINISHED = ["Completed", "Rejected", "Expired", "Cancelled"];
const CANCELLABLE = ["Requested", "TimeProposed", "Accepted"];

function ChangeTimeForm({ booking, onDone, onCancel }) {
    const toast = useToast();
    const [form, setForm] = useState({ date: booking.date, time: booking.time, timeMode: booking.timeMode || "strict", flexMinutes: booking.flexMinutes || 30 });
    const [busy, setBusy] = useState(false);
    const set = (key, value) => setForm(prev => ({ ...prev, [key]: value }));
    const submit = async event => {
        event.preventDefault();
        setBusy(true);
        try {
            const data = await api(`/bookings/${booking.id}/time`, { method: "PATCH", body: { ...form, flexMinutes: form.timeMode === "flexible" ? Number(form.flexMinutes) : 0 } });
            toast(data.message);
            emitDataChanged();
            onDone(data.booking);
        } catch (err) {
            toast(err.message, true);
        } finally {
            setBusy(false);
        }
    };
    return (
        <form className="an-change-time" onSubmit={submit}>
            <div className="form-row">
                <label>Date<input type="date" required min={todayISO()} value={form.date} onChange={e => set("date", e.target.value)} /></label>
                <label>Time<input type="time" required step="900" value={form.time} onChange={e => set("time", e.target.value)} /></label>
            </div>
            <div className="an-seg" role="radiogroup" aria-label="Timing preference">
                <button type="button" role="radio" aria-checked={form.timeMode === "strict"} className={form.timeMode === "strict" ? "active" : ""} onClick={() => set("timeMode", "strict")}><i className="fas fa-lock" /> Exact time</button>
                <button type="button" role="radio" aria-checked={form.timeMode === "flexible"} className={form.timeMode === "flexible" ? "active" : ""} onClick={() => set("timeMode", "flexible")}><i className="fas fa-arrows-left-right" /> Flexible</button>
            </div>
            {form.timeMode === "flexible" && (
                <label className="an-range">
                    <span>Give or take <strong>±{form.flexMinutes} min</strong></span>
                    <input type="range" min="15" max="60" step="15" value={form.flexMinutes} onChange={e => set("flexMinutes", Number(e.target.value))} aria-label="Flexible window in minutes" />
                </label>
            )}
            <div className="an-inline-actions">
                <button className="save-btn" type="submit" disabled={busy}><i className="fas fa-check" /> {busy ? "Saving..." : "Save new time"}</button>
                <button className="outline-btn" type="button" onClick={onCancel}>Back</button>
            </div>
        </form>
    );
}

function ReviewForm({ booking, onDone }) {
    const toast = useToast();
    const [rating, setRating] = useState(booking.rating || 0);
    const [comment, setComment] = useState((booking.review && booking.review.comment) || "");
    const [busy, setBusy] = useState(false);
    const submit = async event => {
        event.preventDefault();
        if (!rating) return toast("Tap a star to rate the service.", true);
        setBusy(true);
        try {
            const data = await api(`/bookings/${booking.id}/review`, { method: "POST", body: { rating, comment } });
            toast(data.message);
            emitDataChanged();
            onDone(data.booking);
        } catch (err) {
            toast(err.message, true);
        } finally {
            setBusy(false);
        }
    };
    return (
        <form className="an-review-form" onSubmit={submit}>
            <span className="an-field-label">{booking.rating ? "Your review" : "How was the service?"}</span>
            <div className="an-star-input" role="radiogroup" aria-label="Rating">
                {[1, 2, 3, 4, 5].map(star => (
                    <button key={star} type="button" role="radio" aria-checked={rating === star} aria-label={`${star} star${star > 1 ? "s" : ""}`} onClick={() => setRating(star)}>
                        <i className={`${star <= rating ? "fas" : "far"} fa-star`} />
                    </button>
                ))}
            </div>
            <textarea maxLength={1000} placeholder="Tell other drivers what went well or what didn't (optional)" value={comment} onChange={e => setComment(e.target.value)} />
            <button className="save-btn" type="submit" disabled={busy}><i className="fas fa-star" /> {busy ? "Saving..." : booking.rating ? "Update review" : "Submit review"}</button>
            {booking.review && booking.review.reply && <p className="an-reply"><strong>Garage replied:</strong> {booking.review.reply}</p>}
        </form>
    );
}

function BookingModal({ booking: initial, onClose }) {
    const toast = useToast();
    const confirm = useConfirm();
    const [booking, setBooking] = useState(initial);
    const [editing, setEditing] = useState(false);
    const [busy, setBusy] = useState(false);
    const b = booking;

    const act = async (path, options, after) => {
        setBusy(true);
        try {
            const data = await api(path, options);
            toast(data.message);
            emitDataChanged();
            if (after) after(data);
            else if (data.booking) setBooking(data.booking);
        } catch (err) {
            toast(err.message, true);
        } finally {
            setBusy(false);
        }
    };

    const cancel = async () => {
        const reason = await confirm({
            title: `Cancel the booking with ${b.mechanic}?`,
            message: "The garage is notified straight away.",
            input: { label: "Reason (optional)", required: false, multiline: false },
            confirmText: "Cancel booking",
            cancelText: "Keep it",
            danger: true
        });
        if (reason === null || reason === false) return;
        act(`/bookings/${b.id}/cancel`, { method: "POST", body: { reason } });
    };

    const remove = async () => {
        if (!(await confirm({ title: "Remove from history?", message: "This booking will be deleted from your list.", confirmText: "Remove", danger: true }))) return;
        act(`/bookings/${b.id}`, { method: "DELETE" }, onClose);
    };

    const canRemove = FINISHED.includes(b.status) && !(b.status === "Completed" && b.rating);

    return (
        <Modal open onClose={onClose} id="bookingModal" contentClassName="modal-content small">
            <span className="section-label">BOOKING DETAILS</span>
            <div id="bookingDetails">
                <div className="an-booking-head">
                    <div>
                        <h2>{b.mechanic || "Garage"}</h2>
                        <p>{b.area || ""}</p>
                    </div>
                    <StatusBadge status={b.status} />
                </div>

                {b.status === "Requested" && (
                    <p className="an-callout"><i className="fas fa-hourglass-half" /> Waiting for the garage to respond · <Countdown expiresAt={b.expiresAt} /></p>
                )}
                {b.status === "TimeProposed" && (
                    <div className="an-callout an-callout-accent">
                        <p><i className="fas fa-clock-rotate-left" /> <strong>The garage suggested a different time:</strong> {formatDate(b.proposedDate)}, {formatTime(b.proposedTime)}</p>
                        {b.proposalNote && <p className="an-muted">“{b.proposalNote}”</p>}
                        <div className="an-inline-actions">
                            <button className="save-btn" type="button" disabled={busy} onClick={() => act(`/bookings/${b.id}/proposal`, { method: "POST", body: { accept: true } })}><i className="fas fa-check" /> Accept new time</button>
                            <button className="outline-btn" type="button" disabled={busy} onClick={() => act(`/bookings/${b.id}/proposal`, { method: "POST", body: { accept: false } })}><i className="fas fa-xmark" /> Decline</button>
                        </div>
                    </div>
                )}
                {b.status === "Rejected" && <p className="an-callout an-callout-danger"><i className="fas fa-circle-xmark" /> The garage couldn't take this booking{b.rejectionReason ? `: ${b.rejectionReason}` : "."}</p>}
                {b.status === "Expired" && <p className="an-callout"><i className="fas fa-clock" /> The garage didn't answer within 15 minutes. Try booking another garage or a different time.</p>}
                {b.status === "Cancelled" && <p className="an-callout"><i className="fas fa-ban" /> Cancelled by {b.cancelledBy === "customer" ? "you" : b.cancelledBy === "mechanic" ? "the garage" : "AutoNexus"}{b.cancelReason ? `: ${b.cancelReason}` : "."}</p>}

                <div className="booking-detail-grid">
                    <div className="booking-detail-box"><span>Service</span><strong>{b.service || "—"}</strong></div>
                    <div className="booking-detail-box"><span>Vehicle</span><strong>{b.vehicleName || "—"}</strong></div>
                    <div className="booking-detail-box"><span>You asked for</span><strong>{requestedWindow(b)}</strong></div>
                    <div className="booking-detail-box"><span>Confirmed time</span><strong>{b.confirmedDate ? `${formatDate(b.confirmedDate)}, ${formatTime(b.confirmedTime)}` : "Not yet"}</strong></div>
                    <div className="booking-detail-box"><span>Estimate</span><strong>{priceRange(b.priceMin, b.priceMax)}</strong></div>
                    <div className="booking-detail-box"><span>Amount</span><strong>{b.status === "Completed" ? formatMoney(b.amount) : "—"}</strong></div>
                </div>
                <p>{b.notes || "No notes."}</p>
                {b.finalNotes && <p className="an-muted"><strong>Garage's notes:</strong> {b.finalNotes}</p>}

                {editing ? (
                    <ChangeTimeForm booking={b} onCancel={() => setEditing(false)} onDone={updated => { setBooking(updated); setEditing(false); }} />
                ) : (
                    <div className="an-inline-actions">
                        {b.garagePhone && !FINISHED.includes(b.status) && <a className="outline-btn" href={`tel:${b.garagePhone}`}><i className="fas fa-phone" /> Call garage</a>}
                        {b.status === "Requested" && <button className="outline-btn" type="button" disabled={busy} onClick={() => setEditing(true)}><i className="fas fa-clock" /> Change time</button>}
                        {CANCELLABLE.includes(b.status) && <button className="outline-btn danger" type="button" disabled={busy} onClick={cancel}><i className="fas fa-xmark" /> Cancel booking</button>}
                        {canRemove && <button className="outline-btn" type="button" disabled={busy} onClick={remove}><i className="fas fa-trash" /> Remove</button>}
                    </div>
                )}

                {b.status === "Completed" && <ReviewForm booking={b} onDone={setBooking} />}

                {b.timeline && b.timeline.length > 0 && (
                    <details className="an-timeline-wrap">
                        <summary>History</summary>
                        <Timeline items={b.timeline} />
                    </details>
                )}
            </div>
        </Modal>
    );
}

const FILTERS = [
    ["all", "All Bookings"],
    ["active", "Active"],
    ["Completed", "Completed"],
    ["Cancelled", "Cancelled"],
    ["Rejected", "Rejected"],
    ["Expired", "Expired"]
];
const ACTIVE = ["Requested", "TimeProposed", "Accepted", "InProgress"];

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
    const [viewBooking, setViewBooking] = useState(null);
    const [query, setQuery] = useState("");
    const [filter, setFilter] = useState("all");
    const [settings, setSettings] = useState(user.settings || { notifications: true, emailUpdates: true });

    useEffect(() => setSettings(user.settings || { notifications: true, emailUpdates: true }), [user.settings]);

    const filtered = useMemo(() => {
        const q = query.trim().toLowerCase();
        return bookings.filter(b =>
            [b.mechanic, b.area, b.service, b.vehicleName, b.date, STATUS_LABELS[b.status] || b.status].join(" ").toLowerCase().includes(q) &&
            (filter === "all" || (filter === "active" ? ACTIVE.includes(b.status) : b.status === filter)));
    }, [bookings, query, filter]);

    const completed = bookings.filter(b => b.status === "Completed").length;
    const activeCount = bookings.filter(b => ACTIVE.includes(b.status)).length;
    const toReview = bookings.filter(b => b.status === "Completed" && !b.rating).length;
    const memberSince = user.createdAt ? new Date(user.createdAt).getFullYear() : new Date().getFullYear();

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
                        <p>Manage your personal details and view your complete mechanic booking history.</p>
                    </div>
                    <div className="top-right">
                        <NotificationBell />
                        <div className="profile-mini"><i className="fas fa-user-circle" /></div>
                    </div>
                </header>

                <section className="profile-hero">
                    <div className="profile-main">
                        <div className="avatar-large" id="avatarLarge">{user.avatar ? <img src={user.avatar} alt="" referrerPolicy="no-referrer" /> : initials(user.name)}</div>
                        <div className="profile-heading">
                            <span className="section-label">VEHICLE OWNER</span>
                            <h2 id="heroName">{user.name || "User"}</h2>
                            <p id="heroEmail">{user.email || "—"}</p>
                            <div className="profile-badges">
                                {/* "Verified Account" was shown to everyone without any verification. */}
                                <span><i className="fas fa-circle-check" /> {user.emailVerified ? "Email verified" : "Active Account"}</span>
                                {user.hasGoogle && <span><i className="fab fa-google" /> Google linked</span>}
                                <span><i className="fas fa-calendar" /> Member since {memberSince}</span>
                            </div>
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
                    <div className="stat-card">
                        <div className="stat-icon"><i className="fas fa-calendar-check" /></div>
                        <div><strong id="bookingCount">{activeCount}</strong><span>Active Bookings</span></div>
                    </div>
                    <div className="stat-card">
                        <div className="stat-icon"><i className="fas fa-screwdriver-wrench" /></div>
                        <div><strong id="serviceCount">{completed}</strong><span>Services Completed</span></div>
                    </div>
                    <div className="stat-card">
                        <div className="stat-icon"><i className="fas fa-star" /></div>
                        <div><strong id="ratingCount">{toReview}</strong><span>Awaiting Your Review</span></div>
                    </div>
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

                <section className="panel bookings-panel">
                    <div className="panel-header booking-header">
                        <div>
                            <span className="section-label">SERVICE HISTORY</span>
                            <h2>My Bookings</h2>
                            <p className="panel-subtitle">Track requests, respond to new times, cancel, and review completed services.</p>
                        </div>
                        <div className="booking-controls">
                            <div className="history-search">
                                <i className="fas fa-search" />
                                <input id="bookingSearch" type="text" placeholder="Search bookings..." value={query} onChange={e => setQuery(e.target.value)} />
                            </div>
                            <select id="bookingFilter" value={filter} onChange={e => setFilter(e.target.value)} aria-label="Filter bookings">
                                {FILTERS.map(([value, label]) => <option key={value} value={value}>{label}</option>)}
                            </select>
                        </div>
                    </div>

                    <div className="booking-table-wrap">
                        <table>
                            <thead>
                                <tr><th>GARAGE</th><th>SERVICE</th><th>VEHICLE</th><th>DATE</th><th>AMOUNT</th><th>STATUS</th><th /></tr>
                            </thead>
                            <tbody id="bookingTableBody">
                                {filtered.length ? filtered.map(b => (
                                    <tr key={b.id} className={b.status === "TimeProposed" ? "an-row-attention" : ""}>
                                        <td>
                                            <div className="mechanic-cell">
                                                <div className="mechanic-avatar"><i className="fas fa-screwdriver-wrench" /></div>
                                                <div><strong>{b.mechanic || "Mechanic"}</strong><span>{b.area || ""}</span></div>
                                            </div>
                                        </td>
                                        <td>{b.service || "—"}</td>
                                        <td>{b.vehicleName || "—"}</td>
                                        <td>{formatDate(b.confirmedDate || b.date)}<br /><small>{formatTime(b.confirmedTime || b.time)}{!b.confirmedDate && b.timeMode === "flexible" ? ` ±${b.flexMinutes}m` : ""}</small></td>
                                        <td>{b.status === "Completed" ? formatMoney(b.amount) : priceRange(b.priceMin, b.priceMax)}</td>
                                        <td><StatusBadge status={b.status} />{b.status === "Completed" && !b.rating && <small className="an-nudge">Rate it</small>}</td>
                                        <td>
                                            <button className="view-booking" type="button" aria-label="View booking" onClick={() => setViewBooking(b)}>
                                                <i className="fas fa-eye" />
                                            </button>
                                        </td>
                                    </tr>
                                )) : (
                                    <tr><td colSpan={7} className="empty-table">No bookings found.</td></tr>
                                )}
                            </tbody>
                        </table>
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
                                <div className="vehicle-row" key={v.id}>
                                    <div className="vehicle-avatar"><i className="fas fa-car" /></div>
                                    <div><strong>{v.name || "Vehicle"}</strong><span>{v.number || "—"}</span></div>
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
            {viewBooking && <BookingModal booking={viewBooking} onClose={() => setViewBooking(null)} />}
        </>
    );
}
