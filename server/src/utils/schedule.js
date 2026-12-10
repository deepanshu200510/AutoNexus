/**
 * Garage opening-hours, availability and capacity logic.
 *
 * Dates and times are kept as local "YYYY-MM-DD" / "HH:MM" strings in the
 * business time zone (IST by default), the same as the rest of the app.
 */
const env = require("../config/env");

const OFFSET = env.businessUtcOffsetMinutes; // minutes east of UTC (IST = 330)
const DAY_NAMES = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"];
const ACTIVE_JOB_STATUSES = ["Accepted", "OnTheWay", "InProgress"];

const toMinutes = hhmm => {
    if (!hhmm || !/^\d{2}:\d{2}$/.test(hhmm)) return null;
    const [h, m] = hhmm.split(":").map(Number);
    return h * 60 + m;
};
const fromMinutes = mins => `${String(Math.floor(mins / 60)).padStart(2, "0")}:${String(mins % 60).padStart(2, "0")}`;

// Local date+time string -> absolute Date
function toDate(date, timeStr) {
    const [y, mo, d] = date.split("-").map(Number);
    const mins = toMinutes(timeStr) || 0;
    return new Date(Date.UTC(y, mo - 1, d, 0, mins) - OFFSET * 60000);
}

// Current local date / minutes / weekday in the business time zone
function localNow(now = new Date()) {
    const local = new Date(now.getTime() + OFFSET * 60000);
    return {
        date: local.toISOString().slice(0, 10),
        minutes: local.getUTCHours() * 60 + local.getUTCMinutes(),
        day: local.getUTCDay()
    };
}

function weekday(date) {
    const [y, mo, d] = date.split("-").map(Number);
    return new Date(Date.UTC(y, mo - 1, d)).getUTCDay();
}

function holidayOn(garage, date) {
    return (garage.holidays || []).find(h => h.date === date) || null;
}

function hoursFor(garage, date) {
    const day = weekday(date);
    const holiday = holidayOn(garage, date);
    if (holiday) return { day, open: false, holiday: holiday.reason || "Day off" };
    return (garage.workingHours || []).find(h => h.day === day) || { day, open: false };
}

// Is the garage within working hours for the whole job [start, start+duration)?
function withinHours(garage, date, startMins, durationMins = 0) {
    const h = hoursFor(garage, date);
    if (!h.open) return false;
    const open = toMinutes(h.start);
    const close = toMinutes(h.end);
    if (open === null || close === null) return false;
    const end = startMins + Math.max(durationMins, 1);
    if (startMins < open || end > close) return false;
    const bs = toMinutes(h.breakStart);
    const be = toMinutes(h.breakEnd);
    if (bs !== null && be !== null && be > bs && startMins < be && end > bs) return false; // overlaps break
    return true;
}

// A "busy" block the mechanic set that overlaps [start, start+duration) on that date, or null.
function blockedAt(garage, date, startMins, durationMins = 0) {
    const end = startMins + Math.max(durationMins, 1);
    return (garage.blockedSlots || []).find(b => {
        if (b.date !== date) return false;
        const bs = toMinutes(b.start);
        const be = toMinutes(b.end);
        return bs !== null && be !== null && startMins < be && end > bs;
    }) || null;
}

// Closed by the owner at that moment?
function closedByOwner(garage, at) {
    if (garage.availability === "permanently_closed") return true;
    if (garage.availability === "temporarily_closed") {
        return !garage.closedUntil || new Date(garage.closedUntil) > at;
    }
    return false;
}

// Re-opens a temporarily closed garage automatically once its date has passed.
function effectiveAvailability(garage, now = new Date()) {
    if (garage.availability === "temporarily_closed" && garage.closedUntil && new Date(garage.closedUntil) <= now) return "open";
    return garage.availability;
}

/** What customers see: "Open now", "Closed - opens 9:00 AM", "Temporarily closed until ..." */
function liveStatus(garage, now = new Date()) {
    const availability = effectiveAvailability(garage, now);
    const { date, minutes } = localNow(now);
    const today = hoursFor(garage, date);
    const todayHours = today.open ? `${today.start}–${today.end}` : today.holiday ? `Day off: ${today.holiday}` : "Closed today";

    if (availability === "permanently_closed") return { state: "permanently_closed", open: false, label: "Permanently closed", todayHours };
    if (availability === "temporarily_closed") {
        return { state: "temporarily_closed", open: false, label: garage.closedUntil ? "Temporarily closed" : "Offline (not taking bookings)", closedUntil: garage.closedUntil, todayHours };
    }
    const openNow = withinHours(garage, date, minutes, 1);
    return { state: openNow ? "open" : "closed_now", open: openNow, label: openNow ? "Open now" : "Closed now", todayHours };
}

// Number of accepted / in-progress jobs overlapping [start, start+duration) on a date.
function overlapping(bookings, date, startMins, durationMins, excludeId) {
    const end = startMins + durationMins;
    return bookings.filter(b => {
        if (excludeId && String(b._id) === String(excludeId)) return false;
        if (!ACTIVE_JOB_STATUSES.includes(b.status)) return false;
        const bDate = b.confirmedDate || b.date;
        if (bDate !== date) return false;
        const bStart = toMinutes(b.confirmedTime || b.time);
        if (bStart === null) return false;
        const bEnd = bStart + (b.durationMins || 60);
        return startMins < bEnd && end > bStart;
    }).length;
}

/**
 * Is the exact slot bookable? Checks owner closure, hours, capacity and that it's in the future.
 * @returns {{ ok: boolean, reason?: string, free?: number }}
 */
function checkSlot(garage, bookings, date, timeStr, durationMins, { excludeId, now = new Date() } = {}) {
    const start = toMinutes(timeStr);
    if (start === null) return { ok: false, reason: "Invalid time." };
    const at = toDate(date, timeStr);
    if (at <= now) return { ok: false, reason: "That time has already passed." };
    if (closedByOwner(garage, at)) return { ok: false, reason: "The garage is closed at that time." };
    if (!withinHours(garage, date, start, durationMins)) return { ok: false, reason: "That's outside the garage's working hours." };
    const block = blockedAt(garage, date, start, durationMins);
    if (block) return { ok: false, reason: `The mechanic is busy from ${block.start} to ${block.end}.`, blocked: true };
    const used = overlapping(bookings, date, start, durationMins, excludeId);
    const free = garage.capacity - used;
    if (free <= 0) return { ok: false, reason: "The garage is fully booked at that time.", free: 0 };
    return { ok: true, free };
}

// Candidate start times inside a flexible window (every 15 minutes).
function windowStarts(timeStr, flexMinutes) {
    const centre = toMinutes(timeStr);
    const out = [];
    for (let m = centre - flexMinutes; m <= centre + flexMinutes; m += 15) {
        if (m >= 0 && m < 24 * 60) out.push(fromMinutes(m));
    }
    // make sure the preferred time itself is first
    return [timeStr, ...out.filter(t => t !== timeStr)];
}

/** First workable start time in the customer's window, or null. */
function firstFreeInWindow(garage, bookings, date, timeStr, mode, flexMinutes, durationMins, opts) {
    const starts = mode === "flexible" ? windowStarts(timeStr, flexMinutes) : [timeStr];
    for (const t of starts) {
        if (checkSlot(garage, bookings, date, t, durationMins, opts).ok) return t;
    }
    return null;
}

// Is `timeStr` inside the customer's window?
function inWindow(preferred, mode, flexMinutes, timeStr) {
    const p = toMinutes(preferred);
    const t = toMinutes(timeStr);
    if (mode !== "flexible") return p === t;
    return Math.abs(t - p) <= flexMinutes;
}

/** Slots for a date (every 30 min) with how many places are free. */
function daySlots(garage, bookings, date, durationMins, now = new Date()) {
    const h = hoursFor(garage, date);
    if (!h.open) return [];
    const open = toMinutes(h.start);
    const close = toMinutes(h.end);
    const slots = [];
    for (let m = Math.ceil(open / 30) * 30; m + durationMins <= close; m += 30) {
        const t = fromMinutes(m);
        const result = checkSlot(garage, bookings, date, t, durationMins, { now });
        slots.push({ time: t, available: result.ok, free: result.ok ? result.free : 0, reason: result.ok ? undefined : result.reason, blocked: result.blocked || undefined });
    }
    return slots;
}

function distanceKm(lat1, lng1, lat2, lng2) {
    const toRad = v => (v * Math.PI) / 180;
    const dLat = toRad(lat2 - lat1);
    const dLng = toRad(lng2 - lng1);
    const a = Math.sin(dLat / 2) ** 2 + Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(dLng / 2) ** 2;
    return 6371 * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
}

// Lat/lng box that contains a circle of radiusKm (for a cheap first filter in MongoDB).
function boundingBox(lat, lng, radiusKm) {
    const dLat = radiusKm / 111;
    const dLng = radiusKm / (111 * Math.max(Math.cos((lat * Math.PI) / 180), 0.01));
    return { lat: { $gte: lat - dLat, $lte: lat + dLat }, lng: { $gte: lng - dLng, $lte: lng + dLng } };
}

module.exports = {
    DAY_NAMES,
    ACTIVE_JOB_STATUSES,
    toMinutes,
    fromMinutes,
    toDate,
    localNow,
    hoursFor,
    holidayOn,
    blockedAt,
    withinHours,
    closedByOwner,
    effectiveAvailability,
    liveStatus,
    checkSlot,
    firstFreeInWindow,
    inWindow,
    daySlots,
    distanceKm,
    boundingBox
};
