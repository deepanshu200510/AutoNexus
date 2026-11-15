import { useCallback, useEffect, useState } from "react";
import { useNavigate } from "react-router-dom";
import { PortalHeader, StatusBadge, STATUS_LABELS } from "../../components/PortalLayout";
import BarChart, { BreakdownBars } from "../../components/BarChart";
import ProvidersMap from "../../components/ProvidersMap";
import { api } from "../../api/client";
import { formatDate } from "../../lib/format";
import { Empty } from "../mechanic/shared";
import GarageReview, { TONES } from "./GarageReview";

const rupees = v => `₹${Number(v || 0).toLocaleString("en-IN")}`;
const shortDay = d => new Date(`${d}T00:00:00`).toLocaleDateString("en-IN", { day: "2-digit", month: "short" });
const ago = date => {
    const mins = Math.round((Date.now() - new Date(date).getTime()) / 60000);
    if (mins < 1) return "just now";
    if (mins < 60) return `${mins} min ago`;
    const h = Math.round(mins / 60);
    return h < 24 ? `${h} h ago` : `${Math.round(h / 24)} d ago`;
};
const METRICS = [["bookings", "New bookings", v => String(v)], ["completed", "Completed", v => String(v)], ["revenue", "Revenue", rupees], ["signups", "Sign-ups", v => String(v)]];
const FEED_ICON = { booking: "fa-receipt", signup: "fa-user-plus", sos: "fa-truck-medical", application: "fa-file-signature" };

export default function AdminOverview() {
    const navigate = useNavigate();
    const [data, setData] = useState(null);
    const [days, setDays] = useState(14);
    const [metric, setMetric] = useState("bookings");
    const [updated, setUpdated] = useState(null);
    const [reviewing, setReviewing] = useState(null);
    const closeReview = useCallback(() => setReviewing(null), []);

    const load = useCallback(async () => {
        try {
            const d = await api("/admin/stats", { query: { days } });
            setData(d);
            setUpdated(new Date());
        } catch { /* keep the last data */ }
    }, [days]);

    useEffect(() => {
        load();
        const t = setInterval(load, 30000);
        window.addEventListener("autonexus:data-updated", load);
        return () => { clearInterval(t); window.removeEventListener("autonexus:data-updated", load); };
    }, [load]);

    if (!data) return <><PortalHeader eyebrow="Admin panel" title="Overview" /><Empty icon="fa-spinner fa-spin" title="Loading…" /></>;
    const s = data.stats;
    const [, metricLabel, metricFormat] = METRICS.find(m => m[0] === metric);
    const cards = [
        ["fa-file-signature", "warning", s.pending, "Pending applications", `${s.rejected} rejected`, "/admin/applications"],
        ["fa-store", "success", s.approved, "Live garages & mechanics", `${s.onlineNow} online now`, "/admin/garages"],
        ["fa-users", "info", s.customers, "Customers", `${s.mechanics} mechanics${s.blocked ? ` · ${s.blocked} blocked` : ""}`, "/admin/users"],
        ["fa-receipt", "", s.activeBookings, "Active bookings", `${s.bookings} total · ${s.doorstepBookings} doorstep`, "/admin/bookings"],
        ["fa-indian-rupee-sign", "success", rupees(s.revenue), "Revenue through AutoNexus", `${s.completed} completed · ${s.completionRate}% completion`, "/admin/bookings"],
        ["fa-truck-medical", "danger", s.activeSos, "Active SOS right now", "Live emergencies", "/admin/sos"]
    ];

    return (
        <>
            <PortalHeader eyebrow="Admin panel" title="Overview" subtitle={`Platform health at a glance${updated ? ` · updated ${updated.toLocaleTimeString("en-IN", { hour: "2-digit", minute: "2-digit" })}` : ""}`}>
                <button type="button" className="pt-btn sm ghost" onClick={load}><i className="fas fa-rotate" /> Refresh</button>
            </PortalHeader>

            {s.pending > 0 && (
                <div className="pt-alert warning"><i className="fas fa-file-signature" /><div><strong>{s.pending} registration{s.pending === 1 ? "" : "s"} waiting for review.</strong> <button type="button" className="an-link-btn" onClick={() => navigate("/admin/applications")}>Open the queue</button></div></div>
            )}
            {s.activeSos > 0 && (
                <div className="pt-alert danger"><i className="fas fa-truck-medical" /><div><strong>{s.activeSos} active SOS.</strong> <button type="button" className="an-link-btn" onClick={() => navigate("/admin/sos")}>Watch live</button></div></div>
            )}

            <section className="pt-grid cols-3 admin-stats">
                {cards.map(([icon, tone, value, label, sub, to]) => (
                    <button key={label} type="button" className="pt-card pt-stat" onClick={() => navigate(to)}>
                        <div className={`pt-stat-icon ${tone}`}><i className={`fas ${icon}`} /></div>
                        <div><strong>{value}</strong><span>{label}</span><small className="pt-stat-sub">{sub}</small></div>
                    </button>
                ))}
            </section>

            <section className="pt-grid main-side">
                <div className="pt-card">
                    <div className="pt-card-head">
                        <div><span className="pt-label">Trend</span><h2>{metricLabel}, last {data.series.length} days</h2></div>
                        <div className="pt-tabs compact" role="tablist">
                            {[7, 14, 30].map(d => <button key={d} type="button" role="tab" aria-selected={days === d} className={days === d ? "active" : ""} onClick={() => setDays(d)}>{d}d</button>)}
                        </div>
                    </div>
                    <div className="pt-tabs compact" role="tablist" style={{ marginBottom: 6 }}>
                        {METRICS.map(([key, label]) => <button key={key} type="button" role="tab" aria-selected={metric === key} className={metric === key ? "active" : ""} onClick={() => setMetric(key)}>{label}</button>)}
                    </div>
                    <BarChart data={data.series.map(r => ({ label: shortDay(r.date), value: r[metric], sub: formatDate(r.date) }))} format={metricFormat} ariaLabel={`${metricLabel} per day`} height={200} emptyText="Nothing in this period yet." />
                </div>
                <div className="pt-stack">
                    <div className="pt-card">
                        <span className="pt-label">All time</span><h2>Bookings by status</h2>
                        {data.statusBreakdown.length
                            ? <BreakdownBars rows={data.statusBreakdown.map(r => ({ label: STATUS_LABELS[r.status] || r.status, value: r.count, tone: TONES[r.status] }))} />
                            : <p className="pt-help">No bookings yet.</p>}
                    </div>
                    <div className="pt-card">
                        <span className="pt-label">Live providers</span><h2>How they work</h2>
                        <BreakdownBars rows={[
                            { label: "Garages (workshop)", value: s.providerTypes.garage },
                            { label: "Garage + doorstep", value: s.providerTypes.both, tone: "info" },
                            { label: "Individual (doorstep)", value: s.providerTypes.mobile, tone: "info" }
                        ]} />
                    </div>
                </div>
            </section>

            <section className="pt-grid main-side">
                <div className="pt-card" style={{ padding: 0, overflow: "hidden" }}>
                    <div className="pt-card-head" style={{ padding: "18px 20px 0" }}><div><span className="pt-label">Coverage</span><h2>Garages &amp; mechanics on the map</h2></div></div>
                    <div style={{ padding: "12px 0 0" }}><ProvidersMap points={data.mapPoints} onSelect={setReviewing} /></div>
                </div>
                <div className="pt-card">
                    <span className="pt-label">Live</span><h2>Activity</h2>
                    {data.activity.length ? (
                        <ul className="pt-feed">
                            {data.activity.map((a, i) => (
                                <li key={i} className={a.kind}>
                                    <i className={`fas ${FEED_ICON[a.kind]}`} />
                                    <div><strong>{a.title}</strong><span>{a.detail}</span></div>
                                    <div className="pt-feed-side">{a.status && <StatusBadge status={a.status} />}<small>{ago(a.at)}</small></div>
                                </li>
                            ))}
                        </ul>
                    ) : <p className="pt-help">Nothing yet.</p>}
                </div>
            </section>

            <section className="pt-grid cols-2">
                <div className="pt-card">
                    <div className="pt-card-head">
                        <div><span className="pt-label">Oldest first</span><h2>Waiting for review</h2></div>
                        <button type="button" className="pt-btn sm ghost" onClick={() => navigate("/admin/applications")}>Open queue</button>
                    </div>
                    {data.pending.length ? (
                        <div className="pt-list">
                            {data.pending.map(g => (
                                <div className="pt-list-item" key={g.id}>
                                    <div className="pt-list-icon"><i className={`fas ${g.offersWorkshop ? "fa-store" : "fa-motorcycle"}`} /></div>
                                    <div className="pt-list-body"><strong>{g.garageName}</strong><span>{g.offersWorkshop ? (g.offersDoorstep ? "Garage + doorstep" : "Garage") : "Individual mechanic"} · {g.city || "—"} · {ago(g.submittedAt)}</span></div>
                                    <button type="button" className="pt-btn sm primary" onClick={() => setReviewing(g.id)}>Review</button>
                                </div>
                            ))}
                        </div>
                    ) : <Empty icon="fa-circle-check" title="All caught up">No registrations waiting.</Empty>}
                </div>
                <div className="pt-card">
                    <span className="pt-label">Most completed jobs</span><h2>Top garages &amp; mechanics</h2>
                    {data.topGarages.length ? (
                        <div className="pt-table-wrap">
                            <table className="pt-table">
                                <thead><tr><th>Name</th><th>Jobs</th><th>Rating</th><th style={{ textAlign: "right" }}>Revenue</th></tr></thead>
                                <tbody>
                                    {data.topGarages.map(g => (
                                        <tr key={g.id} className="pt-row-link" onClick={() => setReviewing(g.id)}>
                                            <td><strong>{g.name}</strong><small>{g.city}</small></td><td>{g.jobs}</td>
                                            <td>{g.rating !== null ? `${g.rating.toFixed(1)} ★ (${g.ratingCount})` : "—"}</td>
                                            <td style={{ textAlign: "right" }}>{rupees(g.revenue)}</td>
                                        </tr>
                                    ))}
                                </tbody>
                            </table>
                        </div>
                    ) : <p className="pt-help">No approved garages yet.</p>}
                    {data.cities.length > 0 && <p className="pt-help mt-1"><i className="fas fa-city" /> {data.cities.map(c => `${c.city} (${c.garages})`).join(" · ")}</p>}
                </div>
            </section>
            {reviewing && <GarageReview garageId={reviewing} onClose={closeReview} />}
        </>
    );
}
