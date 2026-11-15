import { useEffect, useMemo, useState } from "react";
import { useNavigate } from "react-router-dom";
import { PortalHeader, StatusBadge } from "../../components/PortalLayout";
import useApiData from "../../hooks/useApiData";
import { api, emitDataChanged } from "../../api/client";
import { useToast } from "../../context/ToastContext";
import { formatMoney, formatTime } from "../../lib/format";
import { Empty } from "./shared";
import { useGarage } from "./MechanicArea";
import { BusyTimes, busyLabel } from "./Availability";

const WEEK = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"];
const pad = n => String(n).padStart(2, "0");
const localToday = () => new Date(Date.now() - new Date().getTimezoneOffset() * 60000).toISOString().slice(0, 10);
const dayOf = b => b.confirmedDate || b.date;
const timeOf = b => b.confirmedTime || b.time;
const TONE = { Requested: "req", TimeProposed: "req", Accepted: "ok", OnTheWay: "way", InProgress: "way", Completed: "done", Rejected: "off", Cancelled: "off" };

function monthLabel(month) {
    const [y, m] = month.split("-").map(Number);
    return new Date(y, m - 1, 1).toLocaleDateString("en-IN", { month: "long", year: "numeric" });
}
function shiftMonth(month, by) {
    const [y, m] = month.split("-").map(Number);
    const d = new Date(y, m - 1 + by, 1);
    return `${d.getFullYear()}-${pad(d.getMonth() + 1)}`;
}
// 6 rows x 7 days, Monday first
function gridDays(month) {
    const [y, m] = month.split("-").map(Number);
    const first = new Date(y, m - 1, 1);
    const start = new Date(first);
    start.setDate(1 - ((first.getDay() + 6) % 7));
    return Array.from({ length: 42 }, (_, i) => {
        const d = new Date(start);
        d.setDate(start.getDate() + i);
        return { date: `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`, inMonth: d.getMonth() === m - 1, day: d.getDate(), weekday: d.getDay() };
    });
}

function DayPanel({ date, bookings, holiday, hours, onClose }) {
    const navigate = useNavigate();
    const toast = useToast();
    const { garage, setGarage } = useGarage();
    const today = localToday();
    const past = date < today;
    const [busy, setBusy] = useState(false);
    const [tab, setTab] = useState("jobs");
    const active = bookings.filter(b => !["Rejected", "Cancelled"].includes(b.status));
    const earned = bookings.filter(b => b.status === "Completed").reduce((s, b) => s + (b.amount || 0), 0);
    useEffect(() => setTab("jobs"), [date]);

    const toggleDayOff = async () => {
        const list = (garage.holidays || []).filter(h => h.date >= today);
        const next = holiday ? list.filter(h => h.date !== date) : [...list, { date, reason: "Day off" }];
        setBusy(true);
        try {
            const data = await api("/mechanic/holidays", { method: "PUT", body: { holidays: next } });
            setGarage(data.garage);
            toast(holiday ? "Day off removed." : `Marked as a day off.${data.declined ? ` ${data.declined} pending request(s) were declined.` : ""}${data.acceptedOnDaysOff ? ` ${data.acceptedOnDaysOff} accepted job(s) are on this day.` : ""}`, Boolean(data.acceptedOnDaysOff), 5000);
            emitDataChanged();
        } catch (err) {
            toast(err.message, true);
        } finally {
            setBusy(false);
        }
    };

    return (
        <aside className="pt-card pt-day-panel">
            <div className="pt-row between">
                <div>
                    <span className="pt-label">{date === today ? "Today" : new Date(`${date}T00:00:00`).toLocaleDateString("en-IN", { weekday: "long" })}</span>
                    <h2>{new Date(`${date}T00:00:00`).toLocaleDateString("en-IN", { day: "numeric", month: "long", year: "numeric" })}</h2>
                    <p className="pt-help">{holiday ? `Day off${holiday.reason ? `: ${holiday.reason}` : ""}` : hours && hours.open ? `Open ${formatTime(hours.start)} – ${formatTime(hours.end)}` : "Closed (weekly day off)"}</p>
                </div>
                <button type="button" className="pt-icon-btn sm" onClick={onClose} aria-label="Close day"><i className="fas fa-xmark" /></button>
            </div>
            {!past && (
                <div className="pt-tabs compact mt-2" role="tablist">
                    <button type="button" role="tab" aria-selected={tab === "jobs"} className={tab === "jobs" ? "active" : ""} onClick={() => setTab("jobs")}>Jobs <span className="count">{active.length}</span></button>
                    <button type="button" role="tab" aria-selected={tab === "busy"} className={tab === "busy" ? "active" : ""} onClick={() => setTab("busy")}>Block hours</button>
                </div>
            )}
            {tab === "jobs" || past ? (
                <>
                    {bookings.length ? (
                        <div className="pt-list">
                            {bookings.map(b => (
                                <button type="button" className="pt-list-item pt-cal-job" key={b.id}
                                    onClick={() => navigate(["Requested", "TimeProposed"].includes(b.status) ? "/mechanic/requests" : b.user ? `/mechanic/customers/${b.user}` : "/mechanic/schedule")}>
                                    <div className={`pt-cal-time ${TONE[b.status] || ""}`}>{formatTime(timeOf(b))}</div>
                                    <div className="pt-list-body">
                                        <strong>{b.service}</strong>
                                        <span>{b.customerName}{b.vehicleName ? ` · ${b.vehicleName}` : ""}{b.serviceMode === "doorstep" ? " · Doorstep" : ""}</span>
                                    </div>
                                    <StatusBadge status={b.status} />
                                </button>
                            ))}
                        </div>
                    ) : <Empty icon="fa-mug-hot" title="No jobs">{past ? "Nothing on this day." : "Nothing booked yet."}</Empty>}
                    {earned > 0 && <p className="pt-help mt-1">Earned this day: <strong>{formatMoney(earned)}</strong></p>}
                    {(garage.blockedSlots || []).some(x => x.date === date) && (
                        <div className="pt-row mt-1">{garage.blockedSlots.filter(x => x.date === date).map(x => <span className="pt-chip" key={x.start}><i className="fas fa-hourglass-half" /> Busy {busyLabel(x)}</span>)}</div>
                    )}
                    {!past && (
                        <div className="pt-row mt-2">
                            <button type="button" className={`pt-btn sm ${holiday ? "" : "danger"}`} disabled={busy} onClick={toggleDayOff}>
                                <i className={`fas ${holiday ? "fa-door-open" : "fa-umbrella-beach"}`} /> {holiday ? "Work this day" : "Take the day off"}
                            </button>
                            <button type="button" className="pt-btn sm" onClick={() => setTab("busy")}><i className="fas fa-hourglass-half" /> Block a few hours</button>
                        </div>
                    )}
                </>
            ) : (
                <div className="mt-1">
                    <p className="pt-help">Customers can't book these hours. The rest of the day stays open.</p>
                    <BusyTimes fixedDate={date} />
                </div>
            )}
        </aside>
    );
}

/** Month view of every job, with days off and busy hours. Click a day for details. */
export default function Calendar() {
    const { garage } = useGarage();
    const today = localToday();
    const [month, setMonth] = useState(today.slice(0, 7));
    const [selected, setSelected] = useState(today);
    const [showCancelled, setShowCancelled] = useState(false);
    const { data, loading } = useApiData("/mechanic/calendar", { query: { month } });

    const bookings = useMemo(() => ((data && data.bookings) || []).filter(b => showCancelled || !["Rejected", "Cancelled"].includes(b.status)), [data, showCancelled]);
    const byDay = useMemo(() => {
        const map = new Map();
        bookings.forEach(b => {
            const key = dayOf(b);
            if (!map.has(key)) map.set(key, []);
            map.get(key).push(b);
        });
        map.forEach(list => list.sort((a, b) => timeOf(a).localeCompare(timeOf(b))));
        return map;
    }, [bookings]);
    const holidays = new Map((garage.holidays || []).map(h => [h.date, h]));
    const blocked = garage.blockedSlots || [];
    const hoursFor = weekday => (garage.workingHours || []).find(h => h.day === weekday);
    const days = gridDays(month);

    const monthJobs = bookings.filter(b => dayOf(b).startsWith(month));
    const upcoming = monthJobs.filter(b => ["Accepted", "OnTheWay", "InProgress"].includes(b.status) && dayOf(b) >= today).length;
    const pendingCount = monthJobs.filter(b => ["Requested", "TimeProposed"].includes(b.status)).length;
    const done = monthJobs.filter(b => b.status === "Completed");
    const daysOff = [...holidays.keys()].filter(d => d.startsWith(month)).length;

    const go = by => {
        const next = shiftMonth(month, by);
        setMonth(next);
        setSelected(next === today.slice(0, 7) ? today : `${next}-01`);
    };
    const selectedDay = days.find(d => d.date === selected);

    return (
        <>
            <PortalHeader eyebrow="Bookings" title="Calendar" subtitle="Every job by day, with your days off and busy hours. Click a day to see its jobs, take it off or block a few hours.">
                <div className="pt-month-nav">
                    <button type="button" className="pt-icon-btn sm" onClick={() => go(-1)} aria-label="Previous month"><i className="fas fa-chevron-left" /></button>
                    <strong>{monthLabel(month)}</strong>
                    <button type="button" className="pt-icon-btn sm" onClick={() => go(1)} aria-label="Next month"><i className="fas fa-chevron-right" /></button>
                </div>
                {month !== today.slice(0, 7) && <button type="button" className="pt-btn sm" onClick={() => { setMonth(today.slice(0, 7)); setSelected(today); }}>Today</button>}
                <label className="pt-inline-field"><input type="checkbox" checked={showCancelled} onChange={e => setShowCancelled(e.target.checked)} /> Show cancelled</label>
            </PortalHeader>

            <section className="pt-grid cols-4 pt-cal-stats">
                {[["fa-calendar-check", "", upcoming, "Upcoming jobs"], ["fa-inbox", "warning", pendingCount, "Waiting for you"], ["fa-flag-checkered", "success", done.length, `Done · ${formatMoney(done.reduce((s, b) => s + (b.amount || 0), 0))}`], ["fa-umbrella-beach", "info", daysOff, "Days off"]].map(([icon, tone, value, label]) => (
                    <div className="pt-card pt-stat compact" key={label}><div className={`pt-stat-icon ${tone}`}><i className={`fas ${icon}`} /></div><div><strong>{value}</strong><span>{label}</span></div></div>
                ))}
            </section>

            <section className="pt-grid pt-cal-layout">
                <div className="pt-card pt-cal-card">
                    <div className="pt-cal" role="grid" aria-label={monthLabel(month)} aria-busy={loading}>
                        {WEEK.map(w => <div className="pt-cal-head" key={w} role="columnheader">{w}</div>)}
                        {days.map(d => {
                            const list = byDay.get(d.date) || [];
                            const holiday = holidays.get(d.date);
                            const hours = hoursFor(d.weekday);
                            const closed = !holiday && !(hours && hours.open);
                            const busyHere = blocked.filter(b => b.date === d.date);
                            const cls = ["pt-cal-day", d.inMonth ? "" : "out", d.date === today ? "today" : "", d.date === selected ? "selected" : "", holiday ? "off" : "", closed ? "closed" : "", d.date < today ? "past" : ""].filter(Boolean).join(" ");
                            return (
                                <button type="button" key={d.date} className={cls} onClick={() => setSelected(d.date)} role="gridcell" aria-selected={d.date === selected}
                                    aria-label={`${d.date}: ${list.length} job(s)${holiday ? ", day off" : ""}`}>
                                    <span className="pt-cal-num">{d.day}{list.length > 0 && <em className="pt-cal-count">{list.length}</em>}</span>
                                    {holiday && <span className="pt-cal-tag off"><i className="fas fa-umbrella-beach" /> {holiday.reason || "Day off"}</span>}
                                    {!holiday && closed && d.inMonth && <span className="pt-cal-tag closed">Closed</span>}
                                    {busyHere.map(b => <span className="pt-cal-tag busy" key={b.start}><i className="fas fa-hourglass-half" /> {b.start}–{b.end}</span>)}
                                    {list.slice(0, 3).map(b => <span className={`pt-cal-ev ${TONE[b.status] || ""}`} key={b.id}><b>{timeOf(b)}</b> {b.service}</span>)}
                                    {list.length > 3 && <span className="pt-cal-more">+{list.length - 3} more</span>}
                                    {list.length > 0 && <span className="pt-cal-dots">{list.slice(0, 5).map(b => <i key={b.id} className={TONE[b.status] || ""} />)}</span>}
                                </button>
                            );
                        })}
                    </div>
                    <div className="pt-map-legend">
                        <span><i className="dot cal-req" /> Request</span>
                        <span><i className="dot cal-ok" /> Accepted</span>
                        <span><i className="dot cal-way" /> On the way / in progress</span>
                        <span><i className="dot cal-done" /> Completed</span>
                        <span><i className="dot cal-off" /> Day off / busy</span>
                    </div>
                </div>
                {selectedDay && (
                    <DayPanel date={selected} bookings={byDay.get(selected) || []} holiday={holidays.get(selected)} hours={hoursFor(selectedDay.weekday)} onClose={() => setSelected(null)} />
                )}
            </section>
        </>
    );
}
