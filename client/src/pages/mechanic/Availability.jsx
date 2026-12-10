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
            <p className="pt-help">How many vehicles you can work on at the same time (bays / mechanics). When you're full, overlapping bookings are blocked automatically.</p>
            <div className="pt-row">
                <button type="button" className="pt-btn" aria-label="Decrease" onClick={() => setCapacity(c => Math.max(1, Number(c) - 1))}><i className="fas fa-minus" /></button>
                <input className="pt-input pt-capacity" type="number" min="1" max="50" value={capacity} onChange={e => setCapacity(e.target.value)} aria-label="Capacity" />
                <button type="button" className="pt-btn" aria-label="Increase" onClick={() => setCapacity(c => Math.min(50, Number(c) + 1))}><i className="fas fa-plus" /></button>
                <button type="button" className="pt-btn primary" disabled={busy || Number(capacity) === garage.capacity} onClick={save}>Save</button>
            </div>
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
            <PortalHeader eyebrow="Your garage" title="Hours & status" subtitle="Open or close your garage, set how many customers you take at once, and your weekly hours." />
            <div className="pt-grid main-side">
                <HoursCard />
                <div className="pt-stack">
                    <StatusCard />
                    <CapacityCard />
                </div>
            </div>
        </>
    );
}
