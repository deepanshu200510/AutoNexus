import { useEffect, useState } from "react";
import { PortalHeader, StatusBadge } from "../../components/PortalLayout";
import { api, emitDataChanged } from "../../api/client";
import { useToast } from "../../context/ToastContext";
import { useConfirm } from "../../context/ConfirmContext";
import { useGarage } from "./MechanicArea";

const DAYS = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"];

// datetime-local value for "now + n hours"
function localInput(date) {
    const d = new Date(date);
    return new Date(d.getTime() - d.getTimezoneOffset() * 60000).toISOString().slice(0, 16);
}

function StatusCard() {
    const { garage, setGarage } = useGarage();
    const toast = useToast();
    const confirm = useConfirm();
    const [mode, setMode] = useState(garage.availability);
    const [until, setUntil] = useState(garage.closedUntil ? localInput(garage.closedUntil) : localInput(Date.now() + 24 * 3600000));
    const [reason, setReason] = useState(garage.closedReason || "");
    const [busy, setBusy] = useState(false);

    useEffect(() => setMode(garage.availability), [garage.availability]);

    const save = async () => {
        if (mode === "permanently_closed" && !(await confirm({
            title: "Close your garage permanently?",
            message: "Your garage disappears from the map and all pending or upcoming bookings are cancelled. Your history stays. You can reopen later from this page.",
            confirmText: "Close permanently",
            danger: true
        }))) return;
        setBusy(true);
        try {
            const body = { availability: mode, closedReason: reason };
            if (mode === "temporarily_closed") body.closedUntil = new Date(until).toISOString();
            const data = await api("/mechanic/availability", { method: "PATCH", body });
            setGarage(data.garage);
            toast(`${data.message}${data.affected ? ` ${data.affected} affected booking(s) handled — customers were notified.` : ""}`);
            emitDataChanged();
        } catch (err) {
            toast(err.message, true);
        } finally {
            setBusy(false);
        }
    };

    const options = [
        ["open", "fa-store", "Open", "Customers can find and book you during working hours."],
        ["temporarily_closed", "fa-store-slash", "Temporarily closed", "Hidden from bookings until the date you choose, then reopens automatically."],
        ["permanently_closed", "fa-door-closed", "Permanently closed", "Removed from the map. Pending bookings are cancelled."]
    ];

    return (
        <div className="pt-card">
            <div className="pt-card-head">
                <div><span className="pt-label">Garage status</span><h2>Open or closed</h2></div>
                <StatusBadge status={garage.availability} />
            </div>
            <div className="pt-choice-list" role="radiogroup" aria-label="Garage status">
                {options.map(([value, icon, title, text]) => (
                    <label key={value} className={`pt-choice${mode === value ? " selected" : ""}`}>
                        <input type="radio" name="availability" value={value} checked={mode === value} onChange={() => setMode(value)} />
                        <i className={`fas ${icon}`} />
                        <span><strong>{title}</strong><small>{text}</small></span>
                    </label>
                ))}
            </div>
            {mode === "temporarily_closed" && (
                <div className="pt-form-grid mt-1">
                    <label className="pt-field"><span>Reopen on</span><input type="datetime-local" min={localInput(Date.now() + 15 * 60000)} value={until} onChange={e => setUntil(e.target.value)} /></label>
                    <label className="pt-field"><span>Reason <small>(shown to customers)</small></span><input maxLength={200} placeholder="e.g. Diwali holidays" value={reason} onChange={e => setReason(e.target.value)} /></label>
                </div>
            )}
            {mode === "permanently_closed" && (
                <label className="pt-field mt-1"><span>Reason <small>(optional)</small></span><input maxLength={200} value={reason} onChange={e => setReason(e.target.value)} /></label>
            )}
            <div className="pt-row mt-1">
                <button type="button" className={`pt-btn ${mode === "permanently_closed" ? "danger solid" : "primary"}`} disabled={busy || (mode === garage.availability && mode === "open")} onClick={save}>
                    <i className="fas fa-check" /> {busy ? "Saving…" : "Save status"}
                </button>
            </div>
        </div>
    );
}

function CapacityCard() {
    const { garage, setGarage } = useGarage();
    const toast = useToast();
    const [capacity, setCapacity] = useState(garage.capacity);
    const [busy, setBusy] = useState(false);
    const save = async () => {
        setBusy(true);
        try {
            const data = await api("/mechanic/settings", { method: "PATCH", body: { capacity: Number(capacity) } });
            setGarage(data.garage);
            toast("Capacity saved.");
        } catch (err) {
            toast(err.message, true);
        } finally {
            setBusy(false);
        }
    };
    return (
        <div className="pt-card">
            <span className="pt-label">Capacity</span>
            <h2>Customers at a time</h2>
            <p className="pt-help">{garage.offersWorkshop ? "How many vehicles you can work on at the same time (bays / mechanics)." : "How many jobs you can handle at the same time (usually 1 if you work alone)."} When you're full, overlapping bookings are blocked automatically.</p>
            <div className="pt-row">
                <button type="button" className="pt-btn" aria-label="Decrease" onClick={() => setCapacity(c => Math.max(1, Number(c) - 1))}><i className="fas fa-minus" /></button>
                <input className="pt-input pt-capacity" type="number" min="1" max="50" value={capacity} onChange={e => setCapacity(e.target.value)} aria-label="Capacity" />
                <button type="button" className="pt-btn" aria-label="Increase" onClick={() => setCapacity(c => Math.min(50, Number(c) + 1))}><i className="fas fa-plus" /></button>
                <button type="button" className="pt-btn primary" disabled={busy || Number(capacity) === garage.capacity} onClick={save}>Save</button>
            </div>
        </div>
    );
}

function ServiceAreaCard() {
    const { garage, setGarage } = useGarage();
    const toast = useToast();
    const [form, setForm] = useState({ offersWorkshop: garage.offersWorkshop !== false, offersDoorstep: Boolean(garage.offersDoorstep), serviceRadiusKm: garage.serviceRadiusKm || 8, doorstepFee: garage.doorstepFee || 0 });
    const [busy, setBusy] = useState(false);
    const changed = form.offersWorkshop !== (garage.offersWorkshop !== false) || form.offersDoorstep !== Boolean(garage.offersDoorstep)
        || Number(form.serviceRadiusKm) !== garage.serviceRadiusKm || Number(form.doorstepFee) !== (garage.doorstepFee || 0);
    const save = async () => {
        if (!form.offersWorkshop && !form.offersDoorstep) return toast("Keep at least one: workshop or doorstep.", true);
        setBusy(true);
        try {
            const data = await api("/mechanic/settings", { method: "PATCH", body: { ...form, serviceRadiusKm: Number(form.serviceRadiusKm), doorstepFee: Number(form.doorstepFee) } });
            setGarage(data.garage);
            toast("Saved. Customers see the change straight away.");
            emitDataChanged();
        } catch (err) {
            toast(err.message, true);
        } finally {
            setBusy(false);
        }
    };
    return (
        <div className="pt-card">
            <span className="pt-label">How you work</span>
            <h2>Workshop &amp; doorstep</h2>
            <div className="pt-choice-list">
                <label className={`pt-choice${form.offersWorkshop ? " selected" : ""}`}>
                    <input type="checkbox" checked={form.offersWorkshop} onChange={e => setForm({ ...form, offersWorkshop: e.target.checked })} />
                    <i className="fas fa-store" /><span><strong>Customers come to my garage</strong><small>Shown as a workshop on the map.</small></span>
                </label>
                <label className={`pt-choice${form.offersDoorstep ? " selected" : ""}`}>
                    <input type="checkbox" checked={form.offersDoorstep} onChange={e => setForm({ ...form, offersDoorstep: e.target.checked })} />
                    <i className="fas fa-motorcycle" /><span><strong>I go to customers</strong><small>Customers inside your travel distance can book doorstep service.</small></span>
                </label>
            </div>
            {form.offersDoorstep && (
                <div className="pt-form-grid mt-1">
                    <label className="pt-field"><span>Travel distance <small>({form.serviceRadiusKm} km)</small></span>
                        <input type="range" min="1" max="50" value={form.serviceRadiusKm} onChange={e => setForm({ ...form, serviceRadiusKm: Number(e.target.value) })} />
                    </label>
                    <label className="pt-field"><span>Visit fee (₹)</span><input type="number" min="0" step="10" value={form.doorstepFee} onChange={e => setForm({ ...form, doorstepFee: e.target.value })} /></label>
                </div>
            )}
            <div className="pt-row mt-1"><button type="button" className="pt-btn primary" disabled={busy || !changed} onClick={save}><i className="fas fa-check" /> Save</button></div>
        </div>
    );
}

function HolidaysCard() {
    const { garage, setGarage } = useGarage();
    const toast = useToast();
    const today = new Date(Date.now() - new Date().getTimezoneOffset() * 60000).toISOString().slice(0, 10);
    const [list, setList] = useState(() => (garage.holidays || []).filter(h => h.date >= today));
    const [date, setDate] = useState("");
    const [reason, setReason] = useState("");
    const [busy, setBusy] = useState(false);
    const save = async next => {
        setBusy(true);
        try {
            const data = await api("/mechanic/holidays", { method: "PUT", body: { holidays: next } });
            setGarage(data.garage);
            setList(data.garage.holidays);
            toast(`${data.message}${data.declined ? ` ${data.declined} pending request(s) on those days were declined.` : ""}${data.acceptedOnDaysOff ? ` Heads up: ${data.acceptedOnDaysOff} accepted job(s) fall on a day off. Check your schedule.` : ""}`, Boolean(data.acceptedOnDaysOff), 6000);
            emitDataChanged();
        } catch (err) {
            toast(err.message, true);
        } finally {
            setBusy(false);
        }
    };
    const add = e => {
        e.preventDefault();
        if (!date) return;
        if (list.some(h => h.date === date)) return toast("That day is already off.", true);
        save([...list, { date, reason }]);
        setDate("");
        setReason("");
    };
    return (
        <div className="pt-card">
            <span className="pt-label">Days off</span>
            <h2>Holidays &amp; leave</h2>
            <p className="pt-help">Customers can't book you on these days. Pending requests on a new day off are declined automatically.</p>
            <form className="pt-holiday-form" onSubmit={add}>
                <input className="pt-input" type="date" min={today} value={date} onChange={e => setDate(e.target.value)} aria-label="Day off" required />
                <input className="pt-input" maxLength={80} placeholder="Reason (optional), e.g. Diwali" value={reason} onChange={e => setReason(e.target.value)} />
                <button type="submit" className="pt-btn primary" disabled={busy || !date}><i className="fas fa-plus" /> Add</button>
            </form>
            {list.length ? (
                <ul className="pt-holiday-list">
                    {list.map(h => (
                        <li key={h.date}>
                            <i className="fas fa-umbrella-beach" />
                            <span><strong>{new Date(`${h.date}T00:00:00`).toLocaleDateString("en-IN", { weekday: "short", day: "2-digit", month: "short", year: "numeric" })}</strong>{h.reason && <small>{h.reason}</small>}</span>
                            <button type="button" className="pt-btn sm ghost" aria-label={`Remove ${h.date}`} disabled={busy} onClick={() => save(list.filter(x => x.date !== h.date))}><i className="fas fa-xmark" /></button>
                        </li>
                    ))}
                </ul>
            ) : <p className="pt-help">No days off planned.</p>}
        </div>
    );
}

/* ---------- Busy hours: block a few hours on a day ---------- */

const fmt12 = t => {
    const [h, m] = t.split(":").map(Number);
    return `${((h + 11) % 12) + 1}:${String(m).padStart(2, "0")} ${h < 12 ? "AM" : "PM"}`;
};
export const busyLabel = b => `${fmt12(b.start)} – ${fmt12(b.end)}`;
const localToday = () => new Date(Date.now() - new Date().getTimezoneOffset() * 60000).toISOString().slice(0, 10);

/** Saves the whole busy-times list (the server drops past ones and declines clashing requests). */
export function useSaveBlocked() {
    const { setGarage } = useGarage();
    const toast = useToast();
    const [busy, setBusy] = useState(false);
    const save = async next => {
        setBusy(true);
        try {
            const data = await api("/mechanic/blocked", { method: "PUT", body: { blocks: next.map(({ date, start, end, reason }) => ({ date, start, end, reason })) } });
            setGarage(data.garage);
            toast(`${data.message}${data.declined ? ` ${data.declined} request(s) in that time were declined.` : ""}${data.acceptedClashes ? ` Heads up: ${data.acceptedClashes} accepted job(s) fall in a busy time.` : ""}`, Boolean(data.acceptedClashes), 6000);
            emitDataChanged();
            return true;
        } catch (err) {
            toast(err.message, true);
            return false;
        } finally {
            setBusy(false);
        }
    };
    return { save, busy };
}

/** Form + list. With `fixedDate` it only handles that day (used in the calendar). */
export function BusyTimes({ fixedDate = null, compact = false }) {
    const { garage } = useGarage();
    const { save, busy } = useSaveBlocked();
    const today = localToday();
    const all = (garage.blockedSlots || []).filter(b => b.date >= today);
    const list = fixedDate ? all.filter(b => b.date === fixedDate) : all;
    const [form, setForm] = useState({ date: fixedDate || today, start: "14:00", end: "16:00", reason: "" });
    const set = key => e => setForm(f => ({ ...f, [key]: e.target.value }));
    const add = async e => {
        e.preventDefault();
        const block = { ...form, date: fixedDate || form.date };
        if (await save([...all, block])) setForm(f => ({ ...f, reason: "" }));
    };
    const remove = b => save(all.filter(x => !(x.date === b.date && x.start === b.start)));
    return (
        <>
            <form className={`pt-busy-form${fixedDate ? " fixed" : ""}`} onSubmit={add}>
                {!fixedDate && <label className="pt-field"><span>Day</span><input type="date" min={today} required value={form.date} onChange={set("date")} /></label>}
                <label className="pt-field"><span>From</span><input type="time" step="900" required value={form.start} onChange={set("start")} /></label>
                <label className="pt-field"><span>To</span><input type="time" step="900" required value={form.end} onChange={set("end")} /></label>
                <label className="pt-field grow"><span>Reason <small>(optional)</small></span><input maxLength={80} placeholder="e.g. Buying parts" value={form.reason} onChange={set("reason")} /></label>
                <button type="submit" className="pt-btn primary" disabled={busy}><i className="fas fa-ban" /> Block</button>
            </form>
            {list.length ? (
                <ul className="pt-holiday-list">
                    {list.map(b => (
                        <li key={`${b.date}-${b.start}`}>
                            <i className="fas fa-hourglass-half" />
                            <span><strong>{fixedDate ? busyLabel(b) : `${new Date(`${b.date}T00:00:00`).toLocaleDateString("en-IN", { weekday: "short", day: "2-digit", month: "short" })} · ${busyLabel(b)}`}</strong>{b.reason && <small>{b.reason}</small>}</span>
                            <button type="button" className="pt-btn sm ghost" aria-label="Remove busy time" disabled={busy} onClick={() => remove(b)}><i className="fas fa-xmark" /></button>
                        </li>
                    ))}
                </ul>
            ) : !compact && <p className="pt-help">No busy times planned.</p>}
        </>
    );
}

function BusyTimesCard() {
    return (
        <div className="pt-card">
            <span className="pt-label">Busy hours</span>
            <h2>Block a few hours</h2>
            <p className="pt-help">Out for parts or a personal errand? Block that time and customers can't book it. The rest of the day stays open.</p>
            <BusyTimes />
        </div>
    );
}

function HoursCard() {
    const { garage, setGarage } = useGarage();
    const toast = useToast();
    const [hours, setHours] = useState(() => [...garage.workingHours].sort((a, b) => a.day - b.day));
    const [busy, setBusy] = useState(false);

    const update = (day, patch) => setHours(list => list.map(h => (h.day === day ? { ...h, ...patch } : h)));
    const copyMonday = () => {
        const mon = hours.find(h => h.day === 1);
        setHours(list => list.map(h => (h.day >= 2 && h.day <= 6 ? { ...mon, day: h.day } : h)));
    };

    const save = async () => {
        setBusy(true);
        try {
            const data = await api("/mechanic/hours", { method: "PUT", body: { workingHours: hours } });
            setGarage(data.garage);
            toast("Working hours saved.");
            emitDataChanged();
        } catch (err) {
            toast(err.message, true);
        } finally {
            setBusy(false);
        }
    };

    return (
        <div className="pt-card">
            <div className="pt-card-head">
                <div><span className="pt-label">Working hours</span><h2>Weekly timetable</h2></div>
                <button type="button" className="pt-btn sm ghost" onClick={copyMonday}><i className="fas fa-copy" /> Copy Monday to Tue–Sat</button>
            </div>
            <p className="pt-help">Customers can only pick times inside these hours, and never during your break.</p>
            <div className="pt-hours">
                <div className="pt-hours-row head" aria-hidden="true"><span>Day</span><span>Open</span><span>Opens</span><span>Closes</span><span className="brk">Break from</span><span className="brk">Break to</span></div>
                {hours.map(h => (
                    <div className={`pt-hours-row${h.open ? "" : " closed"}`} key={h.day}>
                        <strong>{DAYS[h.day]}</strong>
                        <label className="pt-switch"><input type="checkbox" checked={h.open} onChange={e => update(h.day, { open: e.target.checked })} aria-label={`${DAYS[h.day]} open`} /><span className="track" /></label>
                        {[["start", "Opens", ""], ["end", "Closes", ""], ["breakStart", "Break from", "brk"], ["breakEnd", "Break to", "brk"]].map(([key, label, cls]) => (
                            <label key={key} className={`pt-time ${cls}`}>
                                <small>{label}</small>
                                <input type="time" disabled={!h.open} value={h[key] || ""} onChange={e => update(h.day, { [key]: e.target.value })} aria-label={`${DAYS[h.day]} ${label.toLowerCase()}`} />
                            </label>
                        ))}
                    </div>
                ))}
            </div>
            <p className="pt-help">Leave both break fields empty for no break.</p>
            <button type="button" className="pt-btn primary" disabled={busy} onClick={save}><i className="fas fa-check" /> {busy ? "Saving…" : "Save hours"}</button>
        </div>
    );
}

export default function Availability() {
    return (
        <>
            <PortalHeader eyebrow="Your garage" title="Hours & status" subtitle="Your weekly hours, days off, open/closed status, how many customers you take at once, and how you work." />
            <div className="pt-grid main-side">
                <div className="pt-stack">
                    <HoursCard />
                    <HolidaysCard />
                    <BusyTimesCard />
                </div>
                <div className="pt-stack">
                    <StatusCard />
                    <CapacityCard />
                    <ServiceAreaCard />
                </div>
            </div>
        </>
    );
}
