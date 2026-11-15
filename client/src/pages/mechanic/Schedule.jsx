import { useMemo, useState } from "react";
import { PortalHeader, StatusBadge } from "../../components/PortalLayout";
import Modal from "../../components/Modal";
import useApiData from "../../hooks/useApiData";
import { useConfirm } from "../../context/ConfirmContext";
import { formatDate, formatMoney, formatTime, todayISO } from "../../lib/format";
import { bookingWhen, Empty, priceRange, Timeline, useAction } from "./shared";
import { JobLocation } from "./JobMap";

function CompleteModal({ booking, onClose }) {
    const [amount, setAmount] = useState(booking.priceMax ? String(booking.priceMax + (booking.doorstepFee || 0)) : "");
    const [notes, setNotes] = useState("");
    const { run, busy } = useAction();
    const submit = async e => {
        e.preventDefault();
        const ok = await run("complete", `/mechanic/bookings/${booking.id}/complete`, { body: { amount: Number(amount), notes } });
        if (ok) onClose();
    };
    return (
        <Modal open onClose={onClose} contentClassName="pt-modal">
            <h2>Complete job</h2>
            <p className="pt-subtitle">{booking.service} for {booking.customerName} · quoted {priceRange(booking.priceMin, booking.priceMax)}{booking.doorstepFee ? ` + ₹${booking.doorstepFee} visit fee` : ""}</p>
            <form onSubmit={submit} className="pt-stack">
                <label className="pt-field"><span>Final bill (₹)</span><input type="number" min="0" step="1" required value={amount} onChange={e => setAmount(e.target.value)} /></label>
                <label className="pt-field"><span>Work done <small>(shown to the customer)</small></span><textarea maxLength={1000} placeholder="e.g. Replaced oil and oil filter, topped up coolant" value={notes} onChange={e => setNotes(e.target.value)} /></label>
                <div className="pt-modal-actions">
                    <button type="button" className="pt-btn ghost" onClick={onClose}>Back</button>
                    <button type="submit" className="pt-btn success" disabled={busy === "complete"}><i className="fas fa-flag-checkered" /> Mark completed</button>
                </div>
            </form>
        </Modal>
    );
}

function JobCard({ b, onStart, onOnWay, onComplete, onCancel, busy }) {
    const [open, setOpen] = useState(false);
    return (
        <article className="pt-card pt-request">
            <div className="pt-request-top">
                <div>
                    <h3>{b.service} {b.serviceMode === "doorstep" && <span className="pt-tag doorstep"><i className="fas fa-location-dot" /> Doorstep</span>}</h3>
                    <div className="pt-request-meta">
                        <span><i className="fas fa-clock" /> {bookingWhen(b)}</span>
                        <span><i className="fas fa-user" /> {b.customerName}{b.customerPhone ? ` · ${b.customerPhone}` : ""}</span>
                        <span><i className="fas fa-car" /> {b.vehicleName}</span>
                        {b.status === "Completed" && <span><i className="fas fa-indian-rupee-sign" /> {formatMoney(b.amount)}</span>}
                    </div>
                </div>
                <StatusBadge status={b.status} />
            </div>
            {["Accepted", "OnTheWay", "InProgress"].includes(b.status) && <JobLocation booking={b} />}
            {b.notes && <p className="muted">“{b.notes}”</p>}
            {(b.rejectionReason || b.cancelReason) && <p className="muted">Reason: {b.rejectionReason || b.cancelReason}</p>}
            <div className="pt-row">
                {b.status === "Accepted" && b.serviceMode === "doorstep" && <button type="button" className="pt-btn primary" disabled={Boolean(busy)} onClick={() => onOnWay(b)}><i className="fas fa-motorcycle" /> I'm on my way</button>}
                {(b.status === "OnTheWay" || (b.status === "Accepted" && b.serviceMode !== "doorstep")) && <button type="button" className="pt-btn primary" disabled={Boolean(busy)} onClick={() => onStart(b)}><i className="fas fa-play" /> {b.status === "OnTheWay" ? "Arrived, start work" : "Start work"}</button>}
                {b.status === "InProgress" && <button type="button" className="pt-btn success" onClick={() => onComplete(b)}><i className="fas fa-flag-checkered" /> Complete</button>}
                {["Accepted", "OnTheWay"].includes(b.status) && <button type="button" className="pt-btn danger" disabled={Boolean(busy)} onClick={() => onCancel(b)}><i className="fas fa-xmark" /> Cancel</button>}
                {b.customerPhone && ["Accepted", "OnTheWay", "InProgress"].includes(b.status) && <a className="pt-btn ghost" href={`tel:${b.customerPhone.replace(/\s+/g, "")}`}><i className="fas fa-phone" /> Call</a>}
                <button type="button" className="pt-btn ghost" onClick={() => setOpen(o => !o)}><i className={`fas fa-chevron-${open ? "up" : "down"}`} /> {open ? "Hide" : "History"}</button>
            </div>
            {open && <Timeline items={b.timeline} />}
        </article>
    );
}

export default function Schedule() {
    const [tab, setTab] = useState("upcoming");
    const { data, loading } = useApiData("/mechanic/bookings", { query: { scope: tab } });
    const confirm = useConfirm();
    const { run, busy } = useAction();
    const [completing, setCompleting] = useState(null);
    const bookings = (data && data.bookings) || [];

    // Group upcoming jobs by day: Today, Tomorrow, then dates.
    const groups = useMemo(() => {
        if (tab !== "upcoming") return [["", bookings]];
        const map = new Map();
        bookings.forEach(b => {
            const d = b.confirmedDate || b.date;
            if (!map.has(d)) map.set(d, []);
            map.get(d).push(b);
        });
        const today = todayISO();
        const tomorrow = new Date(Date.parse(today) + 864e5).toISOString().slice(0, 10);
        return [...map.entries()]
            .sort(([a], [b]) => a.localeCompare(b))
            .map(([d, list]) => [d === today ? "Today" : d === tomorrow ? "Tomorrow" : formatDate(d), list.sort((x, y) => (x.confirmedTime || x.time).localeCompare(y.confirmedTime || y.time))]);
    }, [bookings, tab]);

    const cancel = async b => {
        const reason = await confirm({
            title: "Cancel this booking?",
            message: `${b.customerName} expects you at ${formatTime(b.confirmedTime)}. They'll be notified with your reason.`,
            input: { label: "Reason", required: true },
            confirmText: "Cancel booking",
            danger: true
        });
        if (reason) run(b.id, `/mechanic/bookings/${b.id}/cancel`, { body: { reason } });
    };

    return (
        <>
            <PortalHeader eyebrow="Bookings" title="Schedule" subtitle="Accepted jobs, work in progress and your booking history." />
            <div className="pt-tabs" role="tablist">
                {[["upcoming", "Upcoming"], ["history", "History"]].map(([key, label]) => (
                    <button key={key} type="button" role="tab" aria-selected={tab === key} className={tab === key ? "active" : ""} onClick={() => setTab(key)}>{label}</button>
                ))}
            </div>
            {loading && !data ? <Empty icon="fa-spinner fa-spin" title="Loading…" /> : bookings.length ? groups.map(([label, list]) => (
                <section key={label || "all"} className="pt-stack">
                    {label && <h2 className="pt-group-title">{label}</h2>}
                    <div className="pt-grid cols-2">
                        {list.map(b => <JobCard key={b.id} b={b} busy={busy} onStart={x => run(x.id, `/mechanic/bookings/${x.id}/start`)} onOnWay={x => run(x.id, `/mechanic/bookings/${x.id}/onway`)} onComplete={setCompleting} onCancel={cancel} />)}
                    </div>
                </section>
            )) : (
                <Empty icon="fa-calendar" title={tab === "upcoming" ? "No upcoming jobs" : "No history yet"}>
                    {tab === "upcoming" ? "Accepted requests appear here." : "Completed, rejected, expired and cancelled bookings appear here."}
                </Empty>
            )}
            {completing && <CompleteModal booking={completing} onClose={() => setCompleting(null)} />}
        </>
    );
}
