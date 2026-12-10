import { useMemo, useState } from "react";
import { useNavigate, useParams } from "react-router-dom";
import { Avatar, PortalHeader, StatusBadge } from "../../components/PortalLayout";
import useApiData from "../../hooks/useApiData";
import { formatDate, formatMoney, formatTime } from "../../lib/format";
import { Empty, Stars, Timeline } from "./shared";

const ACTIVE = ["Requested", "TimeProposed", "Accepted", "OnTheWay", "InProgress"];
const dayOf = b => b.confirmedDate || b.date;
const timeOf = b => b.confirmedTime || b.time;
const monthsSince = d => {
    if (!d) return "";
    const m = Math.round((Date.now() - new Date(d).getTime()) / (30 * 86400000));
    return m < 1 ? "this month" : m === 1 ? "1 month ago" : `${m} months ago`;
};

function BookingRow({ b }) {
    const [open, setOpen] = useState(false);
    return (
        <div className={`pt-history-item${open ? " open" : ""}`}>
            <button type="button" className="pt-history-head" onClick={() => setOpen(o => !o)} aria-expanded={open}>
                <div className="pt-history-date"><strong>{new Date(`${dayOf(b)}T00:00:00`).toLocaleDateString("en-IN", { day: "2-digit" })}</strong><small>{new Date(`${dayOf(b)}T00:00:00`).toLocaleDateString("en-IN", { month: "short", year: "2-digit" })}</small></div>
                <div className="pt-list-body">
                    <strong>{b.service}</strong>
                    <span>{formatTime(timeOf(b))} · {b.vehicleName || "Vehicle"}{b.serviceMode === "doorstep" ? " · Doorstep" : " · At the garage"}</span>
                </div>
                <div className="pt-history-side">
                    {b.status === "Completed" && <strong>{formatMoney(b.amount)}</strong>}
                    <StatusBadge status={b.status} />
                </div>
                <i className={`fas fa-chevron-${open ? "up" : "down"} muted`} />
            </button>
            {open && (
                <div className="pt-history-body">
                    {b.notes && <p><span className="pt-label">Customer's note</span><br />{b.notes}</p>}
                    {b.finalNotes && <p><span className="pt-label">Work done</span><br />{b.finalNotes}</p>}
                    {b.serviceMode === "doorstep" && b.serviceLocation && <p><span className="pt-label">Address</span><br />{b.serviceLocation.address}</p>}
                    {b.rating && <p><Stars value={b.rating} /> {b.review && b.review.comment}</p>}
                    {(b.rejectionReason || b.cancelReason) && <p className="muted">Reason: {b.rejectionReason || b.cancelReason}</p>}
                    <Timeline items={b.timeline} />
                </div>
            )}
        </div>
    );
}

/** One customer's full history with this garage. */
export default function CustomerDetail() {
    const { id } = useParams();
    const navigate = useNavigate();
    const { data, loading, error } = useApiData(`/mechanic/customers/${id}`);
    const [tab, setTab] = useState("all");

    const bookings = (data && data.bookings) || [];
    const shown = useMemo(() => bookings.filter(b => tab === "all" || (tab === "upcoming" ? ACTIVE.includes(b.status) : tab === "done" ? b.status === "Completed" : ["Cancelled", "Rejected", "Expired"].includes(b.status))), [bookings, tab]);

    const back = <button type="button" className="pt-btn sm ghost" onClick={() => navigate("/mechanic/customers")}><i className="fas fa-arrow-left" /> All customers</button>;
    if (loading && !data) return <><PortalHeader eyebrow="Customers" title="Customer">{back}</PortalHeader><Empty icon="fa-spinner fa-spin" title="Loading…" /></>;
    if (!data) return <><PortalHeader eyebrow="Customers" title="Customer">{back}</PortalHeader><Empty icon="fa-user-slash" title="Customer not found">{error ? error.message : "They may not have booked with you."}</Empty></>;

    const { customer: c, stats, vehicles } = data;
    const next = bookings.filter(b => ACTIVE.includes(b.status)).sort((a, b) => `${dayOf(a)} ${timeOf(a)}`.localeCompare(`${dayOf(b)} ${timeOf(b)}`))[0];
    const counts = { all: bookings.length, upcoming: bookings.filter(b => ACTIVE.includes(b.status)).length, done: stats.completed, other: bookings.filter(b => ["Cancelled", "Rejected", "Expired"].includes(b.status)).length };

    return (
        <>
            <PortalHeader eyebrow="Customers" title={c.name} subtitle={`${c.city ? `${c.city} · ` : ""}${stats.firstVisit ? `Customer since ${formatDate(stats.firstVisit)}` : "No completed visits yet"}`}>
                {back}
                {c.phone && <a className="pt-btn sm primary" href={`tel:${c.phone.replace(/\s+/g, "")}`}><i className="fas fa-phone" /> Call {c.phone}</a>}
            </PortalHeader>

            <section className="pt-grid main-side">
                <div className="pt-stack">
                    <div className="pt-card pt-customer-hero">
                        <Avatar user={{ name: c.name, avatar: c.avatar }} className="pt-avatar xl" />
                        <div className="pt-customer-stats">
                            {[["Visits", stats.completed], ["Spent", formatMoney(stats.spent)], ["Avg. per visit", stats.completed ? formatMoney(Math.round(stats.spent / stats.completed)) : "—"], ["Their rating", stats.avgRating ? `${stats.avgRating} ★` : "—"]].map(([label, value]) => (
                                <div key={label}><strong>{value}</strong><span>{label}</span></div>
                            ))}
                        </div>
                    </div>
                    <div className="pt-card">
                        <div className="pt-card-head"><div><h2>Service history</h2><p>Every booking this customer made with you. Click one for details.</p></div></div>
                        <div className="pt-tabs compact" role="tablist">
                            {[["all", "All"], ["upcoming", "Upcoming"], ["done", "Completed"], ["other", "Cancelled"]].map(([k, l]) => (
                                <button key={k} type="button" role="tab" aria-selected={tab === k} className={tab === k ? "active" : ""} onClick={() => setTab(k)}>{l} <span className="count">{counts[k]}</span></button>
                            ))}
                        </div>
                        {shown.length ? <div className="pt-history">{shown.map(b => <BookingRow key={b.id} b={b} />)}</div> : <Empty icon="fa-receipt" title="Nothing here" />}
                    </div>
                </div>
                <div className="pt-stack">
                    {next && (
                        <div className="pt-card pt-next-job">
                            <span className="pt-label">Next job</span>
                            <h2>{next.service}</h2>
                            <p>{formatDate(dayOf(next))}, {formatTime(timeOf(next))} · <StatusBadge status={next.status} /></p>
                            <button type="button" className="pt-btn sm mt-1" onClick={() => navigate(["Requested", "TimeProposed"].includes(next.status) ? "/mechanic/requests" : "/mechanic/schedule")}>Open in {["Requested", "TimeProposed"].includes(next.status) ? "Requests" : "Schedule"} <i className="fas fa-arrow-right" /></button>
                        </div>
                    )}
                    <div className="pt-card">
                        <span className="pt-label">Vehicles</span>
                        <h2>Their vehicles</h2>
                        {vehicles.length ? (
                            <div className="pt-list">
                                {vehicles.map(v => (
                                    <div className="pt-list-item" key={v.name}>
                                        <div className="pt-list-icon"><i className="fas fa-car" /></div>
                                        <div className="pt-list-body"><strong>{v.name}</strong><span>{v.visits} visit{v.visits === 1 ? "" : "s"}{v.lastVisit ? ` · last ${monthsSince(v.lastVisit)}` : ""}</span></div>
                                    </div>
                                ))}
                            </div>
                        ) : <p className="pt-help">No vehicle details.</p>}
                    </div>
                    <div className="pt-card">
                        <span className="pt-label">Contact</span>
                        <div className="pt-list">
                            {[["fa-phone", "Phone", c.phone || "—"], ["fa-location-dot", "City", c.city || "—"], ["fa-calendar", "Last visit", stats.lastVisit ? `${formatDate(stats.lastVisit)} (${monthsSince(stats.lastVisit)})` : "—"], ["fa-ban", "Cancelled", `${stats.cancelled} booking${stats.cancelled === 1 ? "" : "s"}`]].map(([icon, label, value]) => (
                                <div className="pt-list-item" key={label}><div className="pt-list-icon"><i className={`fas ${icon}`} /></div><div className="pt-list-body"><span>{label}</span><strong>{value}</strong></div></div>
                            ))}
                        </div>
                    </div>
                </div>
            </section>
        </>
    );
}
