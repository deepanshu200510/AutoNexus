import { useEffect, useRef, useState } from "react";
import Modal from "../../components/Modal";
import { PortalHeader, StatusBadge } from "../../components/PortalLayout";
import useApiData from "../../hooks/useApiData";
import { api, emitDataChanged } from "../../api/client";
import { useToast } from "../../context/ToastContext";
import { useConfirm } from "../../context/ConfirmContext";
import { formatDate, formatTime } from "../../lib/format";
import { downloadCsv } from "../../lib/csv";
import { createMap, destroyMap, divIcon, escapeHTML, L } from "../../lib/map";
import { Empty, priceRange, requestedWindow, Timeline } from "../mechanic/shared";

const rupees = v => `₹${Number(v || 0).toLocaleString("en-IN")}`;
const dt = d => (d ? new Date(d).toLocaleString("en-IN", { day: "2-digit", month: "short", hour: "2-digit", minute: "2-digit" }) : "—");

/* ======================= Bookings ======================= */

function PointsMap({ points, height = 240 }) {
    const el = useRef(null);
    useEffect(() => {
        const valid = points.filter(p => p && Number.isFinite(p.lat));
        if (!valid.length) return undefined;
        const map = createMap(el.current, { zoomControl: true, center: [valid[0].lat, valid[0].lng], zoom: 13 });
        valid.forEach(p => L.marker([p.lat, p.lng], { icon: divIcon(`<div class="pt-job-pin ${p.cls}"><i class="fas ${p.icon}"></i></div>`, [30, 30], [15, 30], [0, -26]) }).addTo(map).bindPopup(escapeHTML(p.label)));
        if (valid.length > 1) {
            L.polyline(valid.map(p => [p.lat, p.lng]), { color: "#c8a96a", weight: 2, dashArray: "6 8" }).addTo(map);
            map.fitBounds(L.latLngBounds(valid.map(p => [p.lat, p.lng])), { padding: [30, 30], maxZoom: 15, animate: false });
        }
        return () => destroyMap(map);
    }, [points]);
    if (!points.some(p => p && Number.isFinite(p.lat))) return null;
    return <div ref={el} className="pt-map" style={{ height }} />;
}

function BookingDetail({ booking, onClose }) {
    const toast = useToast();
    const confirm = useConfirm();
    const [b, setB] = useState(booking);
    const where = b.serviceLocation || b.customerLocation;
    const cancel = async () => {
        const reason = await confirm({ title: "Cancel this booking?", message: "Both the customer and the mechanic are notified with your reason.", input: { label: "Reason", required: true, minLength: 5 }, confirmText: "Cancel booking", danger: true });
        if (!reason) return;
        try {
            const res = await api(`/admin/bookings/${b.id}/cancel`, { method: "POST", body: { reason } });
            toast(res.message);
            setB(res.booking);
            emitDataChanged();
        } catch (err) { toast(err.message, true); }
    };
    return (
        <Modal open onClose={onClose} contentClassName="pt-modal wide">
            <div className="pt-row between">
                <div><span className="pt-label">Booking · {b.serviceMode === "doorstep" ? "Doorstep" : "Workshop"}</span><h2>{b.service}</h2></div>
                <StatusBadge status={b.status} />
            </div>
            <div className="pt-grid cols-2">
                <div className="pt-list">
                    {[["fa-user", "Customer", `${b.customerName}${b.customerPhone ? ` · ${b.customerPhone}` : ""}`],
                        ["fa-store", "Garage / mechanic", `${b.mechanic}${b.garagePhone ? ` · ${b.garagePhone}` : ""}`],
                        ["fa-car", "Vehicle", b.vehicleName || "—"],
                        ["fa-calendar", "Asked for", requestedWindow(b)],
                        ["fa-calendar-check", "Confirmed", b.confirmedDate ? `${formatDate(b.confirmedDate)}, ${formatTime(b.confirmedTime)}` : "—"],
                        ["fa-location-dot", "Where", b.serviceMode === "doorstep" ? (b.serviceLocation ? b.serviceLocation.address : "—") : "At the garage"],
                        ["fa-route", "Distance", b.distanceKm !== null && b.distanceKm !== undefined ? `${b.distanceKm} km` : "—"],
                        ["fa-indian-rupee-sign", b.status === "Completed" ? "Final bill" : "Estimate", b.status === "Completed" ? rupees(b.amount) : `${priceRange(b.priceMin, b.priceMax)}${b.doorstepFee ? ` + ₹${b.doorstepFee} visit` : ""}`]
                    ].map(([icon, label, value]) => (
                        <div className="pt-list-item" key={label}><div className="pt-list-icon"><i className={`fas ${icon}`} /></div><div className="pt-list-body"><span>{label}</span><strong>{value}</strong></div></div>
                    ))}
                </div>
                <div className="pt-stack">
                    <PointsMap points={[where && { ...where, cls: "customer", icon: b.serviceMode === "doorstep" ? "fa-location-dot" : "fa-user", label: b.serviceMode === "doorstep" ? `Doorstep: ${where.address || ""}` : "Customer booked from here" }]} />
                    {b.notes && <p className="muted">“{b.notes}”</p>}
                    {(b.rejectionReason || b.cancelReason) && <p className="muted">Reason: {b.rejectionReason || b.cancelReason} {b.cancelledBy ? `(by ${b.cancelledBy})` : ""}</p>}
                    {b.rating && <p><strong>{"★".repeat(b.rating)}</strong> {b.review && b.review.comment}</p>}
                </div>
            </div>
            <h3 className="pt-group-title">Timeline</h3>
            <Timeline items={b.timeline} />
            <div className="pt-modal-actions">
                <button type="button" className="pt-btn ghost" onClick={onClose}>Close</button>
                {["Requested", "TimeProposed", "Accepted", "OnTheWay", "InProgress"].includes(b.status) && <button type="button" className="pt-btn danger" onClick={cancel}><i className="fas fa-ban" /> Cancel booking</button>}
            </div>
        </Modal>
    );
}

export function AdminBookings() {
    const [status, setStatus] = useState("all");
    const [mode, setMode] = useState("all");
    const [q, setQ] = useState("");
    const [from, setFrom] = useState("");
    const [to, setTo] = useState("");
    const query = { status: status === "all" ? undefined : status, mode: mode === "all" ? undefined : mode, q: q.trim() || undefined, from: from || undefined, to: to || undefined };
    const { data, loading } = useApiData("/admin/bookings", { query });
    const [open, setOpen] = useState(null);
    const list = (data && data.bookings) || [];
    const exportCsv = () => downloadCsv(`autonexus-bookings-${new Date().toISOString().slice(0, 10)}.csv`, [
        ["Created", b => new Date(b.createdAt).toLocaleString("en-IN")], ["Customer", b => b.customerName], ["Phone", b => b.customerPhone],
        ["Garage / mechanic", b => b.mechanic], ["Service", b => b.service], ["Vehicle", b => b.vehicleName], ["Mode", b => b.serviceMode],
        ["Date", b => b.confirmedDate || b.date], ["Time", b => b.confirmedTime || b.time], ["Status", b => b.status], ["Amount", b => (b.status === "Completed" ? b.amount : "")],
        ["Rating", b => b.rating || ""], ["Distance km", b => (b.distanceKm ?? "")]
    ], list);

    return (
        <>
            <PortalHeader eyebrow="Admin panel" title="Bookings" subtitle="Every booking on the platform. Open one to see its map and timeline, or cancel it." />
            <div className="pt-filters">
                <input className="pt-input" type="search" placeholder="Search customer, garage, service, phone" value={q} onChange={e => setQ(e.target.value)} aria-label="Search bookings" />
                <select className="pt-input" value={status} onChange={e => setStatus(e.target.value)} aria-label="Status">
                    {[["all", "All statuses"], ["active", "Active (any)"], ["Requested", "Requested"], ["TimeProposed", "New time proposed"], ["Accepted", "Accepted"], ["OnTheWay", "On the way"], ["InProgress", "In progress"], ["Completed", "Completed"], ["Rejected", "Rejected"], ["Expired", "Expired"], ["Cancelled", "Cancelled"]].map(([v, l]) => <option key={v} value={v}>{l}</option>)}
                </select>
                <select className="pt-input" value={mode} onChange={e => setMode(e.target.value)} aria-label="Workshop or doorstep">
                    <option value="all">Workshop + doorstep</option><option value="workshop">Workshop</option><option value="doorstep">Doorstep</option>
                </select>
                <label className="pt-inline-field">From <input className="pt-input" type="date" value={from} onChange={e => setFrom(e.target.value)} /></label>
                <label className="pt-inline-field">To <input className="pt-input" type="date" value={to} onChange={e => setTo(e.target.value)} /></label>
                <button type="button" className="pt-btn sm pt-push" disabled={!list.length} onClick={exportCsv}><i className="fas fa-file-csv" /> Export CSV</button>
            </div>
            {loading && !data ? <Empty icon="fa-spinner fa-spin" title="Loading…" /> : list.length ? (
                <div className="pt-card pt-table-wrap">
                    <table className="pt-table">
                        <thead><tr><th>When</th><th>Customer</th><th>Garage / mechanic</th><th>Service</th><th>Where</th><th>Amount</th><th>Status</th></tr></thead>
                        <tbody>
                            {list.map(b => (
                                <tr key={b.id} className="pt-row-link" onClick={() => setOpen(b)} tabIndex={0} onKeyDown={e => e.key === "Enter" && setOpen(b)}>
                                    <td><strong>{formatDate(b.confirmedDate || b.date)}</strong><small>{formatTime(b.confirmedTime || b.time)}</small></td>
                                    <td>{b.customerName}<small>{b.vehicleName}</small></td>
                                    <td>{b.mechanic}</td>
                                    <td>{b.service}</td>
                                    <td>{b.serviceMode === "doorstep" ? <span className="pt-tag doorstep"><i className="fas fa-location-dot" /> Doorstep</span> : "Workshop"}</td>
                                    <td>{b.status === "Completed" ? rupees(b.amount) : "—"}</td>
                                    <td><StatusBadge status={b.status} /></td>
                                </tr>
                            ))}
                        </tbody>
                    </table>
                    <p className="pt-help" style={{ padding: "10px 4px 0" }}>{list.length} booking{list.length === 1 ? "" : "s"}{list.length === 500 ? " (showing the latest 500; narrow the filters)" : ""}</p>
                </div>
            ) : <Empty icon="fa-receipt" title="No bookings found">Try different filters.</Empty>}
            {open && <BookingDetail booking={open} onClose={() => setOpen(null)} />}
        </>
    );
}

/* ======================= SOS ======================= */

export function AdminSos() {
    const toast = useToast();
    const confirm = useConfirm();
    const [tab, setTab] = useState("active");
    const { data, loading } = useApiData("/admin/sos", { query: { status: tab } });
    const el = useRef(null);
    const mapRef = useRef(null);
    const layer = useRef(null);
    const events = (data && data.events) || [];

    useEffect(() => {
        const map = createMap(el.current, { zoomControl: true });
        mapRef.current = map;
        layer.current = L.layerGroup().addTo(map);
        return () => { mapRef.current = null; destroyMap(map); };
    }, []);
    useEffect(() => {
        if (!mapRef.current || !layer.current) return;
        layer.current.clearLayers();
        const pts = [];
        events.filter(e => e.location).forEach(e => {
            const cls = e.status === "Searching" ? "sos" : e.status === "Assigned" ? "way" : "base";
            L.marker([e.location.latitude, e.location.longitude], { icon: divIcon(`<div class="pt-job-pin ${cls}"><i class="fas fa-triangle-exclamation"></i></div>`, [30, 30], [15, 30], [0, -26]) })
                .bindPopup(`<strong>${escapeHTML(e.type)}</strong><br>${escapeHTML(e.customerName || "")} · ${escapeHTML(e.status)}${e.garageName ? `<br>Helper: ${escapeHTML(e.garageName)}` : ""}`).addTo(layer.current);
            pts.push([e.location.latitude, e.location.longitude]);
        });
        if (pts.length) {
            const fit = () => { if (!mapRef.current || mapRef.current._anRemoved) return; mapRef.current.invalidateSize({ animate: false, pan: false }); mapRef.current.fitBounds(L.latLngBounds(pts), { padding: [30, 30], maxZoom: 14, animate: false }); };
            fit();
            setTimeout(fit, 350);
        }
    }, [events]);

    // Live view: refresh every 15 s while watching active SOS
    useEffect(() => {
        if (tab !== "active") return undefined;
        const t = setInterval(() => emitDataChanged(), 15000);
        return () => clearInterval(t);
    }, [tab]);

    const resolve = async e => {
        if (!(await confirm({ title: "Close this SOS?", message: "Use this for false alarms or if the customer is unreachable. Both sides are notified.", confirmText: "Close SOS", danger: true }))) return;
        try { const res = await api(`/admin/sos/${e.id}/resolve`, { method: "POST" }); toast(res.message); emitDataChanged(); } catch (err) { toast(err.message, true); }
    };

    return (
        <>
            <PortalHeader eyebrow="Admin panel" title="SOS monitor" subtitle="Live roadside emergencies and who's helping. Updates every 15 seconds." />
            <div className="pt-tabs" role="tablist">
                {[["active", "Active now"], ["all", "All SOS"]].map(([k, l]) => <button key={k} type="button" role="tab" aria-selected={tab === k} className={tab === k ? "active" : ""} onClick={() => setTab(k)}>{l}</button>)}
            </div>
            <section className="pt-grid main-side">
                <div className="pt-card" style={{ padding: 0, overflow: "hidden" }}>
                    <div ref={el} className="pt-map" style={{ height: 460, borderRadius: 0, border: 0 }} />
                    <div className="pt-map-legend"><span><i className="dot sos" /> Searching for help</span><span><i className="dot way" /> Helper assigned</span><span><i className="dot base" /> Closed</span></div>
                </div>
                <div className="pt-card">
                    <span className="pt-label">{events.length} {tab === "active" ? "active" : "total"}</span><h2>Requests</h2>
                    {loading && !data ? <Empty icon="fa-spinner fa-spin" title="Loading…" /> : events.length ? (
                        <div className="pt-list">
                            {events.map(e => (
                                <div className="pt-list-item" key={e.id}>
                                    <div className="pt-list-body">
                                        <strong>{e.type}</strong>
                                        <span>{e.customerName || "Customer"}{e.customerPhone ? ` · ${e.customerPhone}` : ""} · {dt(e.createdAt)}</span>
                                        <span>{e.garageName ? `Helper: ${e.garageName}` : `${e.alerted} alerted · ${e.declined} declined`}{e.location ? "" : " · no location"}</span>
                                    </div>
                                    <div className="pt-feed-side">
                                        <StatusBadge status={e.status} />
                                        {["Searching", "Assigned"].includes(e.status) && <button type="button" className="pt-btn sm danger" onClick={() => resolve(e)}>Close</button>}
                                    </div>
                                </div>
                            ))}
                        </div>
                    ) : <Empty icon="fa-circle-check" title={tab === "active" ? "No active SOS" : "No SOS yet"}>{tab === "active" ? "All quiet right now." : ""}</Empty>}
                </div>
            </section>
        </>
    );
}

/* ======================= Reviews ======================= */

export function AdminReviews() {
    const toast = useToast();
    const confirm = useConfirm();
    const [filter, setFilter] = useState("all");
    const [q, setQ] = useState("");
    const { data, loading, reload } = useApiData("/admin/reviews", { query: { filter, q: q.trim() || undefined } });
    const reviews = (data && data.reviews) || [];
    const hide = async r => {
        const reason = await confirm({ title: "Hide this review?", message: "Customers won't see it and the garage's rating is recalculated without it.", input: { label: "Reason (internal)", required: true, multiline: false }, confirmText: "Hide review", danger: true });
        if (!reason) return;
        try { const res = await api(`/admin/reviews/${r.id}/hide`, { method: "POST", body: { reason } }); toast(res.message); reload(); } catch (err) { toast(err.message, true); }
    };
    const unhide = async r => {
        try { const res = await api(`/admin/reviews/${r.id}/unhide`, { method: "POST" }); toast(res.message); reload(); } catch (err) { toast(err.message, true); }
    };
    return (
        <>
            <PortalHeader eyebrow="Admin panel" title="Reviews" subtitle="Hide fake or abusive reviews. Hidden reviews don't count towards ratings." />
            <div className="pt-filters">
                <input className="pt-input" type="search" placeholder="Search customer, garage, text" value={q} onChange={e => setQ(e.target.value)} aria-label="Search reviews" />
                <div className="pt-tabs" role="tablist">
                    {[["all", "All"], ["low", "1–2 stars"], ["hidden", "Hidden"]].map(([k, l]) => <button key={k} type="button" role="tab" aria-selected={filter === k} className={filter === k ? "active" : ""} onClick={() => setFilter(k)}>{l}</button>)}
                </div>
            </div>
            {loading && !data ? <Empty icon="fa-spinner fa-spin" title="Loading…" /> : reviews.length ? (
                <div className="pt-grid cols-2">
                    {reviews.map(r => (
                        <article className={`pt-card pt-review-card${r.review.hidden ? " hidden" : ""}`} key={r.id}>
                            <div className="pt-row between">
                                <div><strong className="pt-stars-text">{"★".repeat(r.rating)}<span>{"★".repeat(5 - r.rating)}</span></strong><small className="muted"> {dt(r.review.createdAt || r.completedAt)}</small></div>
                                {r.review.hidden ? <span className="an-status an-status-expired">Hidden</span> : null}
                            </div>
                            <p>{r.review.comment || <em className="muted">No comment</em>}</p>
                            <p className="muted">{r.customerName} → <strong>{r.mechanic}</strong> · {r.service}</p>
                            {r.review.reply && <p className="pt-reply"><strong>Reply:</strong> {r.review.reply}</p>}
                            {r.review.hidden && r.review.hiddenReason && <p className="muted">Hidden because: {r.review.hiddenReason}</p>}
                            <div className="pt-row">
                                {r.review.hidden
                                    ? <button type="button" className="pt-btn sm" onClick={() => unhide(r)}><i className="fas fa-eye" /> Show again</button>
                                    : <button type="button" className="pt-btn sm danger" onClick={() => hide(r)}><i className="fas fa-eye-slash" /> Hide</button>}
                            </div>
                        </article>
                    ))}
                </div>
            ) : <Empty icon="fa-star" title="No reviews here" />}
        </>
    );
}

/* ======================= Announcements ======================= */

export function AdminAnnounce() {
    const toast = useToast();
    const confirm = useConfirm();
    const [form, setForm] = useState({ audience: "all", title: "", message: "" });
    const [busy, setBusy] = useState(false);
    const [sent, setSent] = useState([]);
    const submit = async e => {
        e.preventDefault();
        const who = { all: "everyone", customers: "all customers", mechanics: "all garages & mechanics" }[form.audience];
        if (!(await confirm({ title: `Send to ${who}?`, message: `"${form.title}" will appear in their notification bell.`, confirmText: "Send" }))) return;
        setBusy(true);
        try {
            const res = await api("/admin/announce", { method: "POST", body: form });
            toast(res.message);
            setSent(list => [{ ...form, at: new Date(), count: res.sent }, ...list]);
            setForm({ ...form, title: "", message: "" });
        } catch (err) { toast(err.message, true); } finally { setBusy(false); }
    };
    return (
        <>
            <PortalHeader eyebrow="Admin panel" title="Announcements" subtitle="Send a message to every customer, every mechanic, or everyone. It shows up in their notification bell." />
            <section className="pt-grid main-side">
                <form className="pt-card pt-stack" onSubmit={submit}>
                    <div className="pt-field"><span>Send to</span>
                        <div className="pt-chip-row">
                            {[["all", "fa-users", "Everyone"], ["customers", "fa-car", "Customers"], ["mechanics", "fa-screwdriver-wrench", "Garages & mechanics"]].map(([v, icon, l]) => (
                                <button type="button" key={v} className={`pt-chip-btn${form.audience === v ? " selected" : ""}`} aria-pressed={form.audience === v} onClick={() => setForm({ ...form, audience: v })}><i className={`fas ${icon}`} /> {l}</button>
                            ))}
                        </div>
                    </div>
                    <label className="pt-field"><span>Title</span><input required minLength={3} maxLength={100} value={form.title} onChange={e => setForm({ ...form, title: e.target.value })} placeholder="e.g. Diwali holiday hours" /></label>
                    <label className="pt-field"><span>Message</span><textarea required minLength={5} maxLength={500} rows={5} value={form.message} onChange={e => setForm({ ...form, message: e.target.value })} placeholder="Keep it short and clear." /></label>
                    <div className="pt-row" style={{ justifyContent: "flex-end" }}><button type="submit" className="pt-btn primary" disabled={busy}><i className="fas fa-bullhorn" /> {busy ? "Sending…" : "Send announcement"}</button></div>
                </form>
                <div className="pt-card">
                    <span className="pt-label">This session</span><h2>Sent</h2>
                    {sent.length ? (
                        <div className="pt-list">{sent.map((a, i) => <div className="pt-list-item" key={i}><div className="pt-list-body"><strong>{a.title}</strong><span>{a.count} recipients · {a.audience} · {a.at.toLocaleTimeString("en-IN", { hour: "2-digit", minute: "2-digit" })}</span></div></div>)}</div>
                    ) : <p className="pt-help">Announcements you send appear here.</p>}
                </div>
            </section>
        </>
    );
}

/* ======================= Contact messages ======================= */

const ago = d => {
    const mins = Math.round((Date.now() - new Date(d).getTime()) / 60000);
    if (mins < 1) return "just now";
    if (mins < 60) return `${mins} min ago`;
    if (mins < 1440) return `${Math.round(mins / 60)} h ago`;
    return new Date(d).toLocaleDateString("en-IN", { day: "2-digit", month: "short" });
};

export function AdminMessages() {
    const toast = useToast();
    const confirm = useConfirm();
    const [filter, setFilter] = useState("all");
    const [q, setQ] = useState("");
    const { data, loading, reload } = useApiData("/admin/messages", { query: { filter, q: q.trim() || undefined } });
    const [openId, setOpenId] = useState(null);
    const messages = (data && data.messages) || [];
    const open = messages.find(m => m.id === openId) || null;

    const patch = async (m, body, quiet = false) => {
        try {
            const res = await api(`/admin/messages/${m.id}`, { method: "PATCH", body });
            if (!quiet) toast(res.message);
            reload();
            emitDataChanged();
        } catch (err) { toast(err.message, true); }
    };
    const select = m => {
        setOpenId(m.id);
        if (!m.read) patch(m, { read: true }, true);
    };
    const remove = async m => {
        if (!(await confirm({ title: "Delete this message?", message: "It's removed for good.", confirmText: "Delete", danger: true }))) return;
        try { const res = await api(`/admin/messages/${m.id}`, { method: "DELETE" }); toast(res.message); setOpenId(null); reload(); emitDataChanged(); } catch (err) { toast(err.message, true); }
    };
    const replyHref = m => `mailto:${encodeURIComponent(m.email)}?subject=${encodeURIComponent("Re: your message to AutoNexus")}&body=${encodeURIComponent(`Hi ${m.name},\n\nThanks for getting in touch.\n\n\n---\nYou wrote on ${new Date(m.createdAt).toLocaleString("en-IN")}:\n${m.message}`)}`;

    return (
        <>
            <PortalHeader eyebrow="Admin panel" title="Messages" subtitle="Messages people send from the Contact form on the home page." />
            <div className="pt-filters">
                <input className="pt-input" type="search" placeholder="Search name, email, message" value={q} onChange={e => setQ(e.target.value)} aria-label="Search messages" />
                <div className="pt-tabs" role="tablist">
                    {[["all", "Inbox"], ["unread", "Unread"], ["archived", "Archived"]].map(([k, l]) => (
                        <button key={k} type="button" role="tab" aria-selected={filter === k} className={filter === k ? "active" : ""} onClick={() => { setFilter(k); setOpenId(null); }}>
                            {l}{k === "unread" && data && data.unread ? <span className="count">{data.unread}</span> : null}
                        </button>
                    ))}
                </div>
            </div>
            {loading && !data ? <Empty icon="fa-spinner fa-spin" title="Loading…" /> : messages.length ? (
                <section className="pt-grid pt-inbox">
                    <div className="pt-card pt-inbox-list">
                        {messages.map(m => (
                            <button type="button" key={m.id} className={`pt-inbox-item${m.read ? "" : " unread"}${openId === m.id ? " active" : ""}`} onClick={() => select(m)}>
                                <span className="pt-inbox-dot" aria-hidden />
                                <span className="pt-inbox-body">
                                    <span className="pt-inbox-top"><strong>{m.name}</strong><small>{ago(m.createdAt)}</small></span>
                                    <span className="pt-inbox-preview">{m.message}</span>
                                    {(m.repliedAt || m.vehicleModel) && <span className="pt-inbox-tags">{m.repliedAt && <em><i className="fas fa-reply" /> Replied</em>}{m.vehicleModel && <em><i className="fas fa-car" /> {m.vehicleModel}</em>}</span>}
                                </span>
                            </button>
                        ))}
                    </div>
                    <div className="pt-card pt-inbox-detail">
                        {open ? (
                            <>
                                <div className="pt-row between">
                                    <div><span className="pt-label">{new Date(open.createdAt).toLocaleString("en-IN", { day: "2-digit", month: "short", year: "numeric", hour: "2-digit", minute: "2-digit" })}</span><h2>{open.name}</h2></div>
                                    {open.repliedAt ? <span className="an-status an-status-completed">Replied</span> : open.archived ? <span className="an-status an-status-expired">Archived</span> : null}
                                </div>
                                <div className="pt-row mt-1">
                                    <a className="pt-chip" href={`mailto:${open.email}`}><i className="fas fa-envelope" /> {open.email}</a>
                                    {open.vehicleModel && <span className="pt-chip"><i className="fas fa-car" /> {open.vehicleModel}</span>}
                                </div>
                                <p className="pt-inbox-text">{open.message}</p>
                                <div className="pt-row">
                                    <a className="pt-btn primary sm" href={replyHref(open)} onClick={() => patch(open, { replied: true }, true)}><i className="fas fa-reply" /> Reply by email</a>
                                    {!open.archived && <button type="button" className="pt-btn sm" onClick={() => patch(open, { read: false })}><i className="fas fa-envelope" /> Mark unread</button>}
                                    <button type="button" className="pt-btn sm" onClick={() => { patch(open, { archived: !open.archived }); setOpenId(null); }}><i className={`fas ${open.archived ? "fa-inbox" : "fa-box-archive"}`} /> {open.archived ? "Move to inbox" : "Archive"}</button>
                                    <button type="button" className="pt-btn sm danger" onClick={() => remove(open)}><i className="fas fa-trash" /> Delete</button>
                                </div>
                            </>
                        ) : <Empty icon="fa-envelope-open-text" title="Pick a message">{data.unread ? `${data.unread} unread` : "You're all caught up."}</Empty>}
                    </div>
                </section>
            ) : <Empty icon="fa-inbox" title={filter === "archived" ? "Nothing archived" : filter === "unread" ? "No unread messages" : "No messages yet"}>Messages from the Contact form on the home page show up here.</Empty>}
        </>
    );
}
