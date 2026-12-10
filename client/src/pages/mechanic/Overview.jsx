import { useNavigate } from "react-router-dom";
import { PortalHeader, StatusBadge } from "../../components/PortalLayout";
import useApiData from "../../hooks/useApiData";
import { formatMoney, formatTime } from "../../lib/format";
import { Countdown, Empty, requestedWindow, Stars, useAction } from "./shared";
import { useGarage } from "./MechanicArea";

export default function Overview() {
    const navigate = useNavigate();
    const { garage } = useGarage();
    const { data, loading } = useApiData("/mechanic/dashboard");
    const { run, busy } = useAction();

    const eyebrow = garage.offersWorkshop ? (garage.offersDoorstep ? "Garage + doorstep service" : "Garage partner") : "Doorstep mechanic";
    if (loading && !data) return <PortalHeader eyebrow={eyebrow} title={garage.garageName} subtitle="Loading your dashboard…" />;
    if (!data) return <PortalHeader eyebrow={eyebrow} title={garage.garageName} subtitle="Couldn't load the dashboard. Refresh to try again." />;

    const { stats, live, requests, today } = data;
    const meterPct = Math.min(100, Math.round((stats.busyNow / Math.max(stats.capacity, 1)) * 100));
    const pending = garage.approvalStatus !== "approved";
    const unit = garage.offersWorkshop ? "bays" : "jobs at a time";
    const checklist = [
        ["Registration submitted", true, null],
        ["At least one service with a price", garage.services.some(s => s.active), "/mechanic/services"],
        ["Working hours set (check them!)", garage.workingHours.some(h => h.open), "/mechanic/availability"],
        [garage.offersWorkshop ? "Photos of your garage" : "A photo of you or your tools", garage.photos.length > 0, "/mechanic/profile"],
        ["Approved by the AutoNexus team", !pending, null]
    ];

    return (
        <>
            <PortalHeader eyebrow={eyebrow} title={garage.garageName}
                subtitle={pending ? "Get set up while we review your registration." : `${live.label} · Today ${live.todayHours}${garage.offersDoorstep ? ` · Travels up to ${garage.serviceRadiusKm} km` : ""}`} />

            {pending && (
                <section className="pt-card pt-setup">
                    <div className="pt-card-head">
                        <div><span className="pt-label">Getting ready</span><h2>Your registration is under review</h2>
                            <p>Customers will see you as soon as you're approved (usually within a day). Everything below can be done now.</p></div>
                        <StatusBadge status="pending" />
                    </div>
                    <ul className="pt-checklist">
                        {checklist.map(([label, done, to]) => (
                            <li key={label} className={done ? "done" : ""}>
                                <i className={`fas ${done ? "fa-circle-check" : "fa-circle"}`} />
                                <span>{label}</span>
                                {!done && to && <button type="button" className="pt-btn sm" onClick={() => navigate(to)}>Do it</button>}
                            </li>
                        ))}
                    </ul>
                </section>
            )}

            {!pending && live.state === "temporarily_closed" && (
                <div className="pt-alert warning"><i className="fas fa-store-slash" /><div>You're {live.closedUntil ? "temporarily closed" : "offline"}{live.closedUntil ? ` until ${new Date(live.closedUntil).toLocaleString("en-IN", { day: "2-digit", month: "short", hour: "2-digit", minute: "2-digit" })}` : ""}. Customers can't book you right now. Use the switch at the top to go online.</div></div>
            )}
            {!garage.services.some(s => s.active) && (
                <div className="pt-alert warning"><i className="fas fa-screwdriver-wrench" /><div>You have no active services, so customers can't book you. <button type="button" className="an-link-btn" onClick={() => navigate("/mechanic/services")}>Add services</button></div></div>
            )}

            <section className="pt-grid cols-4">
                <button type="button" className="pt-card pt-stat" onClick={() => navigate("/mechanic/requests")}>
                    <div className="pt-stat-icon warning"><i className="fas fa-inbox" /></div>
                    <div><strong>{stats.newRequests}</strong><span>New requests</span></div>
                </button>
                <button type="button" className="pt-card pt-stat" onClick={() => navigate("/mechanic/schedule")}>
                    <div className="pt-stat-icon info"><i className="fas fa-calendar-day" /></div>
                    <div><strong>{stats.todayJobs}</strong><span>Jobs today · {stats.upcoming} upcoming</span></div>
                </button>
                <div className="pt-card pt-stat">
                    <div className="pt-stat-icon success"><i className="fas fa-indian-rupee-sign" /></div>
                    <div><strong>{formatMoney(stats.earnings.today) === "—" ? "₹0" : formatMoney(stats.earnings.today)}</strong><span>Earned today · {formatMoney(stats.earnings.month) === "—" ? "₹0" : formatMoney(stats.earnings.month)} this month</span></div>
                </div>
                <button type="button" className="pt-card pt-stat" onClick={() => navigate("/mechanic/reviews")}>
                    <div className="pt-stat-icon"><i className="fas fa-star" /></div>
                    <div><strong>{stats.ratingCount ? stats.rating.toFixed(1) : "—"}</strong><span>{stats.ratingCount} review{stats.ratingCount === 1 ? "" : "s"} · {stats.completedJobs} jobs done</span></div>
                </button>
            </section>

            <section className="pt-grid main-side">
                <div className="pt-stack">
                    <div className="pt-card">
                        <div className="pt-card-head">
                            <div><span className="pt-label">Needs your answer</span><h2>New requests</h2></div>
                            <button type="button" className="pt-btn sm ghost" onClick={() => navigate("/mechanic/requests")}>View all</button>
                        </div>
                        {requests.length ? (
                            <div className="pt-list">
                                {requests.map(b => (
                                    <div className="pt-list-item" key={b.id}>
                                        <div className="pt-list-icon"><i className="fas fa-wrench" /></div>
                                        <div className="pt-list-body">
                                            <strong>{b.service} · {b.vehicleName} {b.serviceMode === "doorstep" && <span className="pt-tag doorstep"><i className="fas fa-location-dot" /> Doorstep</span>}</strong>
                                            <span>{b.customerName} · {requestedWindow(b)}{b.distanceKm !== null && b.distanceKm !== undefined ? ` · ${b.distanceKm} km away` : ""}</span>
                                        </div>
                                        <Countdown expiresAt={b.expiresAt} />
                                    </div>
                                ))}
                            </div>
                        ) : <Empty icon="fa-inbox" title="No new requests">New booking requests show up here. You have 15 minutes to answer each one.</Empty>}
                    </div>

                    <div className="pt-card">
                        <div className="pt-card-head">
                            <div><span className="pt-label">Today</span><h2>Today's schedule</h2></div>
                            <button type="button" className="pt-btn sm ghost" onClick={() => navigate("/mechanic/schedule")}>Full schedule</button>
                        </div>
                        {today.length ? (
                            <div className="pt-list">
                                {today.map(b => (
                                    <div className="pt-list-item" key={b.id}>
                                        <div className="pt-list-icon"><i className="fas fa-clock" /></div>
                                        <div className="pt-list-body">
                                            <strong>{formatTime(b.confirmedTime)} · {b.service} {b.serviceMode === "doorstep" && <span className="pt-tag doorstep"><i className="fas fa-location-dot" /> Doorstep</span>}</strong>
                                            <span>{b.customerName} · {b.vehicleName}{b.serviceMode === "doorstep" && b.serviceLocation ? ` · ${b.serviceLocation.address}` : ""}</span>
                                        </div>
                                        <StatusBadge status={b.status} />
                                        {b.status === "Accepted" && b.serviceMode === "doorstep" && (
                                            <button type="button" className="pt-btn sm" disabled={busy === b.id}
                                                onClick={() => run(b.id, `/mechanic/bookings/${b.id}/onway`)}><i className="fas fa-motorcycle" /> On my way</button>
                                        )}
                                        {(b.status === "OnTheWay" || (b.status === "Accepted" && b.serviceMode !== "doorstep")) && (
                                            <button type="button" className="pt-btn sm primary" disabled={busy === b.id}
                                                onClick={() => run(b.id, `/mechanic/bookings/${b.id}/start`)}>Start</button>
                                        )}
                                    </div>
                                ))}
                            </div>
                        ) : <Empty icon="fa-mug-hot" title="Nothing booked for today">Accepted jobs for today will appear here.</Empty>}
                    </div>
                </div>

                <div className="pt-stack">
                    <div className="pt-card">
                        <span className="pt-label">Right now</span>
                        <h2>Capacity</h2>
                        <p className="pt-subtitle">{stats.busyNow} of {stats.capacity} {unit} busy</p>
                        <div className={`pt-meter${meterPct >= 100 ? " full" : ""}`}><span style={{ width: `${meterPct}%` }} /></div>
                        <p className="pt-help">When you're at your limit, new bookings for that time are blocked automatically.</p>
                        <button type="button" className="pt-btn sm ghost" onClick={() => navigate("/mechanic/availability")}>Change capacity &amp; hours</button>
                    </div>
                    <div className="pt-card">
                        <span className="pt-label">Earnings</span>
                        <h2>{formatMoney(stats.earnings.total) === "—" ? "₹0" : formatMoney(stats.earnings.total)}</h2>
                        <p className="pt-subtitle">All-time from completed jobs</p>
                        <div className="pt-list">
                            {[["Today", stats.earnings.today], ["This week", stats.earnings.week], ["This month", stats.earnings.month]].map(([label, value]) => (
                                <div className="pt-list-item" key={label}>
                                    <div className="pt-list-body"><strong>{label}</strong></div>
                                    <span>₹{Number(value || 0).toLocaleString("en-IN")}</span>
                                </div>
                            ))}
                        </div>
                    </div>
                    <div className="pt-card">
                        <span className="pt-label">Reputation</span>
                        <h2>{stats.ratingCount ? `${stats.rating.toFixed(1)} / 5` : "No reviews yet"}</h2>
                        {stats.ratingCount ? <Stars value={stats.rating} size={18} /> : <p className="pt-help">Only customers whose job you completed can review you.</p>}
                    </div>
                </div>
            </section>
        </>
    );
}
