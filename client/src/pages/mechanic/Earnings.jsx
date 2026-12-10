import { useState } from "react";
import { PortalHeader } from "../../components/PortalLayout";
import BarChart, { BreakdownBars } from "../../components/BarChart";
import useApiData from "../../hooks/useApiData";
import { formatDate } from "../../lib/format";
import { Empty } from "./shared";

const rupees = v => `₹${Number(v || 0).toLocaleString("en-IN")}`;
const shortDay = d => new Date(`${d}T00:00:00`).toLocaleDateString("en-IN", { day: "2-digit", month: "short" });

export default function Earnings() {
    const [days, setDays] = useState(30);
    const { data, loading } = useApiData("/mechanic/earnings", { query: { days } });

    return (
        <>
            <PortalHeader eyebrow="Your business" title="Earnings" subtitle="What you've earned from completed jobs.">
                <div className="pt-tabs compact" role="tablist">
                    {[7, 30, 90].map(d => <button key={d} type="button" role="tab" aria-selected={days === d} className={days === d ? "active" : ""} onClick={() => setDays(d)}>{d} days</button>)}
                </div>
            </PortalHeader>
            {loading && !data ? <Empty icon="fa-spinner fa-spin" title="Loading…" /> : data && (
                <>
                    <section className="pt-grid cols-4">
                        {[["fa-indian-rupee-sign", "success", rupees(data.total), `Earned in ${data.days} days`],
                            ["fa-flag-checkered", "info", data.jobs, "Jobs completed"],
                            ["fa-receipt", "", rupees(data.average), "Average per job"],
                            ["fa-location-dot", "warning", data.doorstepJobs, "Doorstep jobs"]].map(([icon, tone, value, label]) => (
                            <div className="pt-card pt-stat" key={label}>
                                <div className={`pt-stat-icon ${tone}`}><i className={`fas ${icon}`} /></div>
                                <div><strong>{value}</strong><span>{label}</span></div>
                            </div>
                        ))}
                    </section>
                    <section className="pt-grid main-side">
                        <div className="pt-card">
                            <span className="pt-label">Per day</span>
                            <h2>Earnings, last {data.days} days</h2>
                            <BarChart data={data.series.map(r => ({ label: shortDay(r.date), value: r.amount, sub: `${formatDate(r.date)} · ${r.jobs} job${r.jobs === 1 ? "" : "s"}` }))}
                                format={rupees} ariaLabel={`Earnings per day for the last ${data.days} days`} emptyText="No completed jobs in this period yet." />
                        </div>
                        <div className="pt-card">
                            <span className="pt-label">By service</span>
                            <h2>Top services</h2>
                            {data.byService.length ? <BreakdownBars rows={data.byService.slice(0, 6).map(s => ({ label: `${s.service} (${s.jobs})`, value: s.amount }))} format={rupees} />
                                : <p className="pt-help">Completed jobs will show here, by service.</p>}
                        </div>
                    </section>
                    <section className="pt-card">
                        <span className="pt-label">Latest</span>
                        <h2>Recent completed jobs</h2>
                        {data.recent.length ? (
                            <div className="pt-table-wrap">
                                <table className="pt-table">
                                    <thead><tr><th>Date</th><th>Customer</th><th>Service</th><th>Where</th><th style={{ textAlign: "right" }}>Amount</th></tr></thead>
                                    <tbody>
                                        {data.recent.map(r => (
                                            <tr key={r.id}><td>{formatDate(r.date)}</td><td>{r.customer}</td><td>{r.service}</td><td>{r.mode === "doorstep" ? "Doorstep" : "Workshop"}</td><td style={{ textAlign: "right" }}><strong>{rupees(r.amount)}</strong></td></tr>
                                        ))}
                                    </tbody>
                                </table>
                            </div>
                        ) : <Empty icon="fa-receipt" title="No completed jobs yet">When you complete a job and enter the bill, it shows up here.</Empty>}
                    </section>
                </>
            )}
        </>
    );
}
