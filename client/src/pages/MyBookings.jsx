import { useEffect, useMemo, useState } from "react";
import { useLocation, useNavigate } from "react-router-dom";
import usePageStyles from "../hooks/usePageStyles";
import profileCss from "../styles/pages/profile.css?inline";
import useApiData from "../hooks/useApiData";
import Modal from "../components/Modal";
import { StatusBadge, STATUS_LABELS } from "../components/PortalLayout";
import { NotificationBell, ProfileShortcut } from "../components/TopbarActions";
import { api, emitDataChanged } from "../api/client";
import { useToast } from "../context/ToastContext";
import { useConfirm } from "../context/ConfirmContext";
import { formatDate, formatMoney, formatTime, todayISO } from "../lib/format";
import { Countdown, FlexPicker, priceRange, requestedWindow, Timeline } from "./mechanic/shared";
import { BookingModal } from "./Mechanics";

function ReceiptButton({ id }) {
    const navigate = useNavigate();
    return <button className="outline-btn" type="button" onClick={() => navigate(`/bookings/${id}/receipt`)}><i className="fas fa-file-invoice" /> Receipt</button>;
}

/* "Set next service reminder" after a completed job: quick 3 / 6 / 12 months or a date. */
const addMonths = (iso, months) => {
    const d = new Date(`${iso}T00:00:00`);
    d.setMonth(d.getMonth() + months);
    return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
};
const doneDay = b => (b.completedAt ? new Date(b.completedAt).toISOString().slice(0, 10) : b.confirmedDate || b.date);

export function NextServiceReminder({ booking, onDone, compact = false }) {
    const toast = useToast();
    const navigate = useNavigate();
    const base = doneDay(booking) > todayISO() ? doneDay(booking) : todayISO();
    const [date, setDate] = useState(addMonths(base, 6));
    const [busy, setBusy] = useState(false);
    const save = async when => {
        setBusy(true);
        try {
            const data = await api(`/bookings/${booking.id}/reminder`, { method: "POST", body: { date: when } });
            toast(data.message);
            emitDataChanged();
            if (onDone) onDone(data.booking);
        } catch (err) {
            toast(err.message, true);
        } finally {
            setBusy(false);
        }
    };
    const skip = async () => {
        try {
            const data = await api(`/bookings/${booking.id}/reminder/skip`, { method: "POST" });
            emitDataChanged();
            if (onDone) onDone(data.booking);
        } catch (err) {
            toast(err.message, true);
        }
    };
    if (booking.followUpReminder) {
        return (
            <p className="an-callout an-followup-set"><i className="fas fa-bell" /> Next service reminder is set. <button type="button" className="an-link" onClick={() => navigate("/reminders")}>See Reminders</button></p>
        );
    }
    return (
        <div className={`an-followup${compact ? " compact" : ""}`}>
            <div className="an-followup-head">
                <i className="fas fa-bell" />
                <div>
                    <strong>{compact ? `${booking.service} done at ${booking.mechanic}` : "Set a reminder for the next service?"}</strong>
                    <span>{compact ? "Want a reminder for the next one?" : "We'll remind you when it's due, on the Reminders page."}</span>
                </div>
            </div>
            <div className="an-followup-actions">
                {[3, 6, 12].map(m => (
                    <button key={m} type="button" className="an-chip-btn" disabled={busy} onClick={() => save(addMonths(base, m))}>In {m} months</button>
                ))}
                <span className="an-followup-date">
                    <input type="date" min={addMonths(todayISO(), 0)} value={date} onChange={e => setDate(e.target.value)} aria-label="Reminder date" />
                    <button type="button" className="save-btn" disabled={busy || !date} onClick={() => save(date)}><i className="fas fa-check" /> Set</button>
                </span>
                {compact && <button type="button" className="an-link" onClick={skip}>No thanks</button>}
            </div>
        </div>
    );
}

const FINISHED = ["Completed", "Rejected", "Expired", "Cancelled"];
const CANCELLABLE = ["Requested", "TimeProposed", "Accepted", "OnTheWay"];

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
                <FlexPicker value={form.flexMinutes} onChange={mins => set("flexMinutes", mins)} time={form.time} />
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

export function BookingDetailsModal({ booking: initial, onClose, onBookAgain }) {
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
                {b.status === "OnTheWay" && <p className="an-callout an-callout-accent"><i className="fas fa-motorcycle" /> <strong>{b.mechanic} is on the way</strong> to {b.serviceLocation ? b.serviceLocation.address : "your location"}. Keep your phone handy.</p>}
                {b.status === "Rejected" && <p className="an-callout an-callout-danger"><i className="fas fa-circle-xmark" /> The garage couldn't take this booking{b.rejectionReason ? `: ${b.rejectionReason}` : "."}</p>}
                {b.status === "Expired" && <p className="an-callout"><i className="fas fa-clock" /> The garage didn't answer within 15 minutes. Try booking another garage or a different time.</p>}
                {b.status === "Cancelled" && <p className="an-callout"><i className="fas fa-ban" /> Cancelled by {b.cancelledBy === "customer" ? "you" : b.cancelledBy === "mechanic" ? "the garage" : "AutoNexus"}{b.cancelReason ? `: ${b.cancelReason}` : "."}</p>}

                <div className="booking-detail-grid">
                    <div className="booking-detail-box"><span>Service</span><strong>{b.service || "—"}</strong></div>
                    <div className="booking-detail-box"><span>Vehicle</span><strong>{b.vehicleName || "—"}</strong></div>
                    <div className="booking-detail-box"><span>You asked for</span><strong>{requestedWindow(b)}</strong></div>
                    <div className="booking-detail-box"><span>Confirmed time</span><strong>{b.confirmedDate ? `${formatDate(b.confirmedDate)}, ${formatTime(b.confirmedTime)}` : "Not yet"}</strong></div>
                    <div className="booking-detail-box"><span>Where</span><strong>{b.serviceMode === "doorstep" ? `Doorstep: ${b.serviceLocation ? b.serviceLocation.address : "your location"}` : "At the garage"}</strong></div>
                    <div className="booking-detail-box"><span>Estimate</span><strong>{priceRange(b.priceMin, b.priceMax)}{b.doorstepFee ? ` + ₹${b.doorstepFee} visit` : ""}</strong></div>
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
                        {b.status === "Completed" && <ReceiptButton id={b.id} />}
                        {FINISHED.includes(b.status) && b.garage && onBookAgain && <button className="outline-btn" type="button" onClick={() => onBookAgain(b)}><i className="fas fa-rotate-right" /> Book again</button>}
                        {canRemove && <button className="outline-btn" type="button" disabled={busy} onClick={remove}><i className="fas fa-trash" /> Remove</button>}
                    </div>
                )}

                {b.status === "Completed" && <NextServiceReminder booking={b} onDone={setBooking} />}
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
const ACTIVE = ["Requested", "TimeProposed", "Accepted", "OnTheWay", "InProgress"];
const whenKey = b => `${b.confirmedDate || b.date} ${b.confirmedTime || b.time}`;

/** "Book again": loads the garage and opens the normal booking form with the same service and vehicle. */
function useBookAgain(vehicles) {
    const toast = useToast();
    const [state, setState] = useState(null);
    const start = async b => {
        try {
            const data = await api(`/garages/${b.garage}`);
            const g = data.garage;
            if (g.live && g.live.state === "permanently_closed") return toast(`${g.name} has closed permanently.`, true);
            const sameService = g.services.find(s => s.id === b.serviceId) || g.services.find(s => s.name === b.service);
            if (!sameService) toast(`${b.service} isn't offered any more. Pick another service.`);
            setState({ garage: g, serviceId: sameService ? sameService.id : undefined, vehicle: b.vehicle, spot: b.serviceMode === "doorstep" ? b.serviceLocation : null, mode: b.serviceMode, origin: b.customerLocation || b.serviceLocation || null });
        } catch (err) {
            toast(err.status === 404 ? "This garage isn't taking bookings any more." : err.message, true);
        }
    };
    const modal = state && (
        <BookingModal garage={state.garage} vehicles={vehicles} initialServiceId={state.serviceId} initialVehicle={state.vehicle}
            initialSpot={state.spot} initialMode={state.mode} origin={state.origin} onClose={() => setState(null)} />
    );
    return { start, modal };
}

export default function MyBookings() {
    usePageStyles(profileCss);
    const navigate = useNavigate();
    const location = useLocation();
    const { data: bookingData, setData } = useApiData("/bookings", { initial: { bookings: [] } });
    const { data: vehicleData } = useApiData("/vehicles", { initial: { vehicles: [] } });
    const bookings = (bookingData && bookingData.bookings) || [];
    const vehicles = (vehicleData && vehicleData.vehicles) || [];
    const [viewBooking, setViewBooking] = useState(null);
    const [query, setQuery] = useState("");
    const [filter, setFilter] = useState("all");
    const again = useBookAgain(vehicles);

    // Opened from elsewhere (dashboard, Find Mechanics, a notification): show that booking straight away.
    const openId = location.state && location.state.openBooking;
    useEffect(() => {
        if (!openId) return;
        const found = bookings.find(b => b.id === openId);
        if (found) {
            setViewBooking(found);
            navigate(".", { replace: true, state: null });
        }
    }, [openId, bookings, navigate]);

    // Upcoming first (soonest first), then everything else newest first.
    const filtered = useMemo(() => {
        const q = query.trim().toLowerCase();
        const list = bookings.filter(b =>
            [b.mechanic, b.area, b.service, b.vehicleName, b.date, STATUS_LABELS[b.status] || b.status].join(" ").toLowerCase().includes(q) &&
            (filter === "all" || (filter === "active" ? ACTIVE.includes(b.status) : b.status === filter)));
        const up = list.filter(b => ACTIVE.includes(b.status)).sort((a, b) => whenKey(a).localeCompare(whenKey(b)));
        return [...up, ...list.filter(b => !ACTIVE.includes(b.status))];
    }, [bookings, query, filter]);

    const updateOne = updated => setData(d => ({ ...d, bookings: d.bookings.map(x => (x.id === updated.id ? updated : x)) }));
    const completed = bookings.filter(b => b.status === "Completed");
    const activeCount = bookings.filter(b => ACTIVE.includes(b.status)).length;
    const spent = completed.reduce((s, b) => s + (b.amount || 0), 0);
    const toReview = completed.filter(b => !b.rating).length;
    // Recently completed jobs that don't have a "next service" reminder yet
    const cutoff = Date.now() - 60 * 864e5;
    const followUps = completed.filter(b => !b.followUpReminder && !b.followUpSkipped && (!b.completedAt || new Date(b.completedAt).getTime() > cutoff)).slice(0, 2);

    return (
        <>
            <main className="dashboard">
                <header className="topbar">
                    <div className="welcome">
                        <span className="eyebrow">SERVICE HISTORY</span>
                        <h1>My Bookings</h1>
                        <p>Track requests, respond to new times, cancel, book again and review completed services.</p>
                    </div>
                    <div className="top-right">
                        <NotificationBell />
                        <ProfileShortcut />
                    </div>
                </header>

                <section className="stats-grid">
                    {[["fa-calendar-check", activeCount, "Active Bookings"], ["fa-screwdriver-wrench", completed.length, "Services Completed"], ["fa-indian-rupee-sign", formatMoney(spent), "Total Spent"], ["fa-star", toReview, "Awaiting Your Review"]].map(([icon, value, label]) => (
                        <div className="stat-card" key={label}>
                            <div className="stat-icon"><i className={`fas ${icon}`} /></div>
                            <div><strong>{value}</strong><span>{label}</span></div>
                        </div>
                    ))}
                </section>

                {followUps.length > 0 && (
                    <section className="an-followup-list">
                        {followUps.map(b => <NextServiceReminder key={b.id} booking={b} compact onDone={updateOne} />)}
                    </section>
                )}

                <section className="panel bookings-panel">
                    <div className="panel-header booking-header">
                        <div>
                            <span className="section-label">ALL BOOKINGS</span>
                            <h2>Upcoming &amp; past</h2>
                            <p className="panel-subtitle">Upcoming bookings are shown first.</p>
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
                                                <div className="mechanic-avatar"><i className={`fas ${b.serviceMode === "doorstep" ? "fa-motorcycle" : "fa-screwdriver-wrench"}`} /></div>
                                                <div><strong>{b.mechanic || "Mechanic"}</strong><span>{b.serviceMode === "doorstep" ? "Came to you" : b.area || ""}</span></div>
                                            </div>
                                        </td>
                                        <td>{b.service || "—"}</td>
                                        <td>{b.vehicleName || "—"}</td>
                                        <td>{formatDate(b.confirmedDate || b.date)}<br /><small>{formatTime(b.confirmedTime || b.time)}{!b.confirmedDate && b.timeMode === "flexible" ? ` ±${b.flexMinutes}m` : ""}</small></td>
                                        <td>{b.status === "Completed" ? formatMoney(b.amount) : priceRange(b.priceMin, b.priceMax)}</td>
                                        <td><StatusBadge status={b.status} />{b.status === "Completed" && !b.rating && <small className="an-nudge">Rate it</small>}</td>
                                        <td>
                                            <div className="an-row-actions">
                                                {FINISHED.includes(b.status) && b.garage && (
                                                    <button className="an-again-btn" type="button" title="Book the same service again" onClick={() => again.start(b)}><i className="fas fa-rotate-right" /> <span>Book again</span></button>
                                                )}
                                                {b.status === "Completed" && (
                                                    <button className="view-booking" type="button" onClick={() => navigate(`/bookings/${b.id}/receipt`)} title="Receipt" aria-label="Receipt"><i className="fas fa-file-invoice" /></button>
                                                )}
                                                <button className="view-booking" type="button" title="View booking" aria-label="View booking" onClick={() => setViewBooking(b)}>
                                                    <i className="fas fa-eye" />
                                                </button>
                                            </div>
                                        </td>
                                    </tr>
                                )) : (
                                    <tr><td colSpan={7} className="empty-table">{bookings.length ? "No bookings match." : <>No bookings yet. <button type="button" className="an-link" onClick={() => navigate("/mechanics")}>Find a mechanic</button></>}</td></tr>
                                )}
                            </tbody>
                        </table>
                    </div>
                </section>
            </main>
            {viewBooking && <BookingDetailsModal booking={viewBooking} onClose={() => setViewBooking(null)} onBookAgain={b => { setViewBooking(null); again.start(b); }} />}
            {again.modal}
        </>
    );
}
