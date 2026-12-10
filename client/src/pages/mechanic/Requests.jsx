import { useState } from "react";
import { PortalHeader, StatusBadge } from "../../components/PortalLayout";
import Modal from "../../components/Modal";
import useApiData from "../../hooks/useApiData";
import { useConfirm } from "../../context/ConfirmContext";
import { formatDate, formatTime, todayISO } from "../../lib/format";
import { Countdown, Empty, priceRange, requestedWindow, useAction, windowTimes } from "./shared";
import { JobLocation } from "./JobMap";

function AcceptModal({ booking, onClose, onDone }) {
    const options = windowTimes(booking);
    const [time, setTime] = useState(options.includes(booking.time) ? booking.time : options[0]);
    const { run, busy } = useAction();
    const submit = async e => {
        e.preventDefault();
        const ok = await run("accept", `/mechanic/bookings/${booking.id}/accept`, { body: { time } });
        if (ok) onDone();
    };
    return (
        <Modal open onClose={onClose} contentClassName="pt-modal" closeClassName="close">
            <h2>Accept request</h2>
            <p className="pt-subtitle">{booking.customerName} asked for {requestedWindow(booking)}.</p>
            <form onSubmit={submit} className="pt-stack">
                {booking.timeMode === "flexible" ? (
                    <label className="pt-field">
                        <span>Confirm a start time <small>(within ±{booking.flexMinutes} min)</small></span>
                        <select value={time} onChange={e => setTime(e.target.value)}>
                            {options.map(t => <option key={t} value={t}>{formatTime(t)}{t === booking.time ? " (preferred)" : ""}</option>)}
                        </select>
                    </label>
                ) : (
                    <div className="pt-alert"><i className="fas fa-lock" /><div>Exact time requested: <strong>{formatTime(booking.time)}</strong>. If that doesn't work, propose a new time instead.</div></div>
                )}
                <div className="pt-modal-actions">
                    <button type="button" className="pt-btn ghost" onClick={onClose}>Back</button>
                    <button type="submit" className="pt-btn success" disabled={busy === "accept"}><i className="fas fa-check" /> {busy ? "Accepting…" : "Accept booking"}</button>
                </div>
            </form>
        </Modal>
    );
}

function ProposeModal({ booking, onClose, onDone }) {
    const [form, setForm] = useState({ date: booking.date, time: booking.time, note: "" });
    const { run, busy } = useAction();
    const submit = async e => {
        e.preventDefault();
        const ok = await run("propose", `/mechanic/bookings/${booking.id}/propose`, { body: form });
        if (ok) onDone();
    };
    return (
        <Modal open onClose={onClose} contentClassName="pt-modal" closeClassName="close">
            <h2>Propose another time</h2>
            <p className="pt-subtitle">The customer can accept or decline your suggestion.</p>
            <form onSubmit={submit} className="pt-stack">
                <div className="pt-form-grid">
                    <label className="pt-field"><span>Date</span><input type="date" required min={todayISO()} value={form.date} onChange={e => setForm({ ...form, date: e.target.value })} /></label>
                    <label className="pt-field"><span>Time</span><input type="time" required step="900" value={form.time} onChange={e => setForm({ ...form, time: e.target.value })} /></label>
                    <label className="pt-field full"><span>Note <small>(optional)</small></span><textarea maxLength={300} placeholder="e.g. All bays are busy at 4 PM, can you come at 5?" value={form.note} onChange={e => setForm({ ...form, note: e.target.value })} /></label>
                </div>
                <div className="pt-modal-actions">
                    <button type="button" className="pt-btn ghost" onClick={onClose}>Back</button>
                    <button type="submit" className="pt-btn primary" disabled={busy === "propose"}><i className="fas fa-paper-plane" /> Send proposal</button>
                </div>
            </form>
        </Modal>
    );
}

export function RequestCard({ booking, onAccept, onPropose, onReject, busy }) {
    const b = booking;
    return (
        <article className="pt-card pt-request">
            <div className="pt-request-top">
                <div>
                    <h3>{b.service} {b.serviceMode === "doorstep" && <span className="pt-tag doorstep"><i className="fas fa-location-dot" /> Doorstep</span>}</h3>
                    <div className="pt-request-meta">
                        <span><i className="fas fa-user" /> {b.customerName}</span>
                        <span><i className="fas fa-car" /> {b.vehicleName}</span>
                        <span><i className="fas fa-indian-rupee-sign" /> {priceRange(b.priceMin, b.priceMax)}{b.doorstepFee ? ` + ₹${b.doorstepFee} visit` : ""}</span>
                        <span><i className="fas fa-hourglass" /> ~{b.durationMins} min</span>
                    </div>
                </div>
                {b.status === "Requested" ? <Countdown expiresAt={b.expiresAt} /> : <StatusBadge status={b.status} />}
            </div>
            <p><i className="fas fa-calendar" /> <strong>{requestedWindow(b)}</strong></p>
            <JobLocation booking={b} />
            {b.status === "TimeProposed" && <p className="muted">You proposed {formatDate(b.proposedDate)} at {formatTime(b.proposedTime)} — waiting for the customer.</p>}
            {b.notes && <p className="muted">“{b.notes}”</p>}
            {b.status === "Requested" && (
                <div className="pt-row">
                    <button type="button" className="pt-btn success" disabled={Boolean(busy)} onClick={() => onAccept(b)}><i className="fas fa-check" /> Accept</button>
                    <button type="button" className="pt-btn" disabled={Boolean(busy)} onClick={() => onPropose(b)}><i className="fas fa-clock-rotate-left" /> Propose time</button>
                    <button type="button" className="pt-btn danger" disabled={Boolean(busy)} onClick={() => onReject(b)}><i className="fas fa-xmark" /> Reject</button>
                </div>
            )}
        </article>
    );
}

export default function Requests() {
    const { data, loading, reload } = useApiData("/mechanic/bookings", { query: { scope: "requests" } });
    const confirm = useConfirm();
    const { run, busy } = useAction();
    const [tab, setTab] = useState("Requested");
    const [accepting, setAccepting] = useState(null);
    const [proposing, setProposing] = useState(null);

    const bookings = (data && data.bookings) || [];
    const list = bookings.filter(b => b.status === tab);
    const counts = { Requested: bookings.filter(b => b.status === "Requested").length, TimeProposed: bookings.filter(b => b.status === "TimeProposed").length };

    const reject = async b => {
        const reason = await confirm({
            title: "Reject this request?",
            message: `${b.customerName} will be told why, so they can book somewhere else.`,
            input: { label: "Reason", placeholder: "e.g. We don't have that part in stock", required: true },
            confirmText: "Reject",
            danger: true
        });
        if (reason) run(b.id, `/mechanic/bookings/${b.id}/reject`, { body: { reason } });
    };

    return (
        <>
            <PortalHeader eyebrow="Bookings" title="Requests" subtitle="Accept, propose another time, or reject. Requests you don't answer within 15 minutes expire automatically." />
            <div className="pt-tabs" role="tablist">
                {[["Requested", "New"], ["TimeProposed", "Waiting on customer"]].map(([key, label]) => (
                    <button key={key} type="button" role="tab" aria-selected={tab === key} className={tab === key ? "active" : ""} onClick={() => setTab(key)}>
                        {label} <span className="count">{counts[key]}</span>
                    </button>
                ))}
            </div>
            {loading && !data ? <Empty icon="fa-spinner fa-spin" title="Loading requests…" /> : list.length ? (
                <div className="pt-grid cols-2">
                    {list.map(b => <RequestCard key={b.id} booking={b} busy={busy} onAccept={setAccepting} onPropose={setProposing} onReject={reject} />)}
                </div>
            ) : (
                <Empty icon="fa-inbox" title={tab === "Requested" ? "No new requests" : "Nothing waiting"}>
                    {tab === "Requested" ? "We'll notify you when a customer books your garage." : "Times you propose show here until the customer answers."}
                </Empty>
            )}
            {accepting && <AcceptModal booking={accepting} onClose={() => setAccepting(null)} onDone={() => { setAccepting(null); reload(); }} />}
            {proposing && <ProposeModal booking={proposing} onClose={() => setProposing(null)} onDone={() => { setProposing(null); reload(); }} />}
        </>
    );
}
