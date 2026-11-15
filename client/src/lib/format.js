/* Shared date/number helpers used by every page. */

const DAY_MS = 24 * 60 * 60 * 1000;

function parseDate(date) {
    if (!date) return null;
    const value = String(date);
    const parsed = new Date(value.includes("T") ? value : `${value}T00:00:00`);
    return Number.isNaN(parsed.getTime()) ? null : parsed;
}

export function formatDate(date, fallback = "--") {
    const parsed = parseDate(date);
    if (!parsed) return date ? String(date) : fallback;
    return parsed.toLocaleDateString("en-IN", { day: "2-digit", month: "short", year: "numeric" });
}

export function formatLongDate(date, fallback = "—") {
    const parsed = parseDate(date);
    if (!parsed) return fallback;
    return parsed.toLocaleDateString("en-IN", { day: "2-digit", month: "long", year: "numeric" });
}

// Whole days from today (midnight) to the date. null when no/invalid date.
export function daysUntil(date) {
    const parsed = parseDate(date);
    if (!parsed) return null;
    const today = new Date();
    today.setHours(0, 0, 0, 0);
    parsed.setHours(0, 0, 0, 0);
    return Math.round((parsed - today) / DAY_MS);
}

// Same as daysUntil but returns Infinity for "no date" (used for sorting / insurance badges).
export function daysRemaining(date) {
    const days = daysUntil(date);
    return days === null ? Infinity : days;
}

export function formatTime(time) {
    if (!time) return "Any time";
    const [hours, minutes] = time.split(":").map(Number);
    if (!Number.isFinite(hours) || !Number.isFinite(minutes)) return time;
    const suffix = hours >= 12 ? "PM" : "AM";
    const h = hours % 12 || 12;
    return `${String(h).padStart(2, "0")}:${String(minutes).padStart(2, "0")} ${suffix}`;
}

export function formatClock(date = new Date()) {
    return date.toLocaleTimeString("en-IN", { hour: "2-digit", minute: "2-digit" });
}

export function formatSize(bytes) {
    if (!bytes) return "0 KB";
    if (bytes < 1024 * 1024) return `${Math.max(1, Math.round(bytes / 1024))} KB`;
    return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

export function formatKm(value) {
    return `${Number(value || 0).toLocaleString("en-IN")} km`;
}

export function formatMoney(amount) {
    return amount ? `₹${Number(amount).toLocaleString("en-IN")}` : "—";
}

// Today's date as YYYY-MM-DD in the user's local time zone.
export function todayISO() {
    const now = new Date();
    return new Date(now.getTime() - now.getTimezoneOffset() * 60000).toISOString().slice(0, 10);
}

export function initials(name) {
    return String(name || "User")
        .split(" ")
        .filter(Boolean)
        .slice(0, 2)
        .map(part => part[0].toUpperCase())
        .join("") || "U";
}

export function healthLabel(score) {
    if (score >= 75) return "Healthy";
    if (score >= 50) return "Needs Attention";
    return "Service Soon";
}

export function getActiveVehicle(vehicles) {
    if (!Array.isArray(vehicles) || !vehicles.length) return null;
    return vehicles.find(v => v.active) || vehicles[0];
}

export const EMPTY_HEALTH = { engine: 0, tyre: 0, brake: 0, battery: 0, overall: 0 };
