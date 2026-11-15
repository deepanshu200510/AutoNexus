import { useCallback, useEffect, useState } from "react";
import { api, emitDataChanged } from "../../api/client";
import { useToast } from "../../context/ToastContext";
import { formatDate, formatTime } from "../../lib/format";

/* Small helpers shared by the mechanic pages. */

export const CATEGORY_LABELS = {
    car_repair: "Car Repair", engine: "Engine", tyres: "Tyres", battery: "Battery", oil: "Oil / Service",
    ac: "AC", electrical: "Electrical", body: "Body / Paint", car_wash: "Car Wash", towing: "Towing", other: "Other"
};

export const toMinutes = hhmm => {
    if (!hhmm) return null;
    const [h, m] = hhmm.split(":").map(Number);
    return h * 60 + m;
};
export const fromMinutes = mins => `${String(Math.floor(mins / 60)).padStart(2, "0")}:${String(mins % 60).padStart(2, "0")}`;

// "Thu, 23 Oct · 10:15 AM (±30 min)" — what the customer asked for.
export function requestedWindow(b) {
    const base = `${formatDate(b.date)} · ${formatTime(b.time)}`;
    return b.timeMode === "flexible" ? `${base} (flexible ±${b.flexMinutes} min)` : `${base} (exact time)`;
}

// Confirmed time if there is one, otherwise the request.
export function bookingWhen(b) {
    if (b.confirmedDate) return `${formatDate(b.confirmedDate)} · ${formatTime(b.confirmedTime)}`;
    return requestedWindow(b);
}

export function priceRange(min, max) {
    if (!min && !max) return "Price on inspection";
    if (min && max && min !== max) return `₹${Number(min).toLocaleString("en-IN")}–${Number(max).toLocaleString("en-IN")}`;
    return `₹${Number(max || min).toLocaleString("en-IN")}`;
}

// Start times the mechanic may pick for a request (every 15 min inside the window).
export function windowTimes(b) {
    if (b.timeMode !== "flexible") return [b.time];
    const centre = toMinutes(b.time);
    const out = [];
    for (let m = centre - b.flexMinutes; m <= centre + b.flexMinutes; m += 15) {
        if (m >= 0 && m < 1440) out.push(fromMinutes(m));
    }
    return out;
}

/** Live "12:34 left" countdown until a request expires. */
export function Countdown({ expiresAt }) {
    const [now, setNow] = useState(Date.now());
    useEffect(() => {
        const t = setInterval(() => setNow(Date.now()), 1000);
        return () => clearInterval(t);
    }, []);
    if (!expiresAt) return null;
    const left = Math.max(0, new Date(expiresAt).getTime() - now);
    const mins = Math.floor(left / 60000);
    const secs = Math.floor((left % 60000) / 1000);
    return (
        <span className={`pt-countdown${left < 5 * 60000 ? " urgent" : ""}`} title="Time left to respond">
            <i className="fas fa-hourglass-half" /> {left ? `${mins}:${String(secs).padStart(2, "0")} left` : "Expiring…"}
        </span>
    );
}

/** Runs an API action with a toast + app-wide refresh. Returns the response or null. */
export function useAction() {
    const toast = useToast();
    const [busy, setBusy] = useState("");
    const run = useCallback(async (key, path, options = {}, successMessage) => {
        setBusy(key);
        try {
            const data = await api(path, { method: "POST", ...options });
            toast(successMessage || data.message || "Done.");
            emitDataChanged();
            return data;
        } catch (err) {
            toast(err.message, true);
            return null;
        } finally {
            setBusy("");
        }
    }, [toast]);
    return { run, busy };
}

export function Stars({ value, size }) {
    return (
        <span className="pt-stars" style={size ? { fontSize: size } : undefined} aria-label={`${value} out of 5 stars`}>
            {[1, 2, 3, 4, 5].map(n => <i key={n} className={`${n <= Math.round(value || 0) ? "fas" : "far"} fa-star`} />)}
        </span>
    );
}

export function Empty({ icon, title, children }) {
    return (
        <div className="pt-empty">
            <i className={`fas ${icon}`} />
            <strong>{title}</strong>
            {children}
        </div>
    );
}

export function Timeline({ items }) {
    if (!items || !items.length) return null;
    return (
        <ul className="pt-timeline">
            {items.map((t, i) => (
                <li key={i}>
                    <strong>{t.status === "TimeProposed" ? "New time proposed" : t.status === "InProgress" ? "Work started" : t.status}</strong>
                    {t.note ? ` — ${t.note}` : ""}
                    <small>{new Date(t.at).toLocaleString("en-IN", { day: "2-digit", month: "short", hour: "2-digit", minute: "2-digit" })} · {t.by}</small>
                </li>
            ))}
        </ul>
    );
}

/**
 * Flexible-time picker: 4 boxes (±15/30/45/60 min). When a start time is chosen,
 * each box also shows the actual window, e.g. "10:00 – 11:00".
 */
export const FLEX_OPTIONS = [15, 30, 45, 60];
export function FlexPicker({ value, onChange, time }) {
    const centre = toMinutes(time);
    return (
        <div className="an-flex-picker" role="radiogroup" aria-label="How flexible is your time?">
            {FLEX_OPTIONS.map(mins => {
                const range = centre !== null
                    ? `${formatTime(fromMinutes(Math.max(0, centre - mins)))} – ${formatTime(fromMinutes(Math.min(1439, centre + mins)))}`
                    : mins === 60 ? "up to 1 hour" : `${mins} minutes`;
                return (
                    <button key={mins} type="button" role="radio" aria-checked={value === mins}
                        className={`an-flex-box${value === mins ? " selected" : ""}`} onClick={() => onChange(mins)}>
                        <strong>±{mins} min</strong>
                        <small>{range}</small>
                    </button>
                );
            })}
        </div>
    );
}
