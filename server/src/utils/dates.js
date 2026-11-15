/**
 * Date-only helpers.
 *
 * Calendar dates (insurance expiry, due dates, date of birth...) are stored as
 * "YYYY-MM-DD" strings, exactly like the original app did. A date-only value
 * has no time zone, so keeping it as a string avoids the classic bug where a
 * Date object saved at midnight IST shows up as the previous day in UTC.
 */

const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;
const TIME_RE = /^([01]\d|2[0-3]):[0-5]\d$/;
const DAY_MS = 24 * 60 * 60 * 1000;

function isDateString(value) {
    if (typeof value !== "string" || !DATE_RE.test(value)) return false;
    const [y, m, d] = value.split("-").map(Number);
    const date = new Date(Date.UTC(y, m - 1, d));
    return date.getUTCFullYear() === y && date.getUTCMonth() === m - 1 && date.getUTCDate() === d;
}

function isTimeString(value) {
    return typeof value === "string" && TIME_RE.test(value);
}

// Mongoose validator for optional date fields ("" / null allowed).
const optionalDate = {
    validator: value => value === undefined || value === null || value === "" || isDateString(value),
    message: props => `${props.path} must be a valid date (YYYY-MM-DD)`
};

const requiredDate = {
    validator: value => isDateString(value),
    message: props => `${props.path} must be a valid date (YYYY-MM-DD)`
};

/**
 * "Today" as a YYYY-MM-DD string. `tzOffsetMinutes` is the value of
 * `new Date().getTimezoneOffset()` sent by the browser, so answers like
 * "due in 3 days" match the user's own calendar, not the server's.
 */
function todayString(tzOffsetMinutes) {
    const offset = Number.isFinite(tzOffsetMinutes) ? tzOffsetMinutes : new Date().getTimezoneOffset();
    const local = new Date(Date.now() - offset * 60 * 1000);
    return local.toISOString().slice(0, 10);
}

function toUTCDay(value) {
    const [y, m, d] = value.split("-").map(Number);
    return Date.UTC(y, m - 1, d);
}

// Whole days from today until `date` (negative when it's in the past).
function daysUntil(date, tzOffsetMinutes) {
    if (!isDateString(date)) return null;
    return Math.round((toUTCDay(date) - toUTCDay(todayString(tzOffsetMinutes))) / DAY_MS);
}

// Whole days since `date` (never negative).
function daysSince(date, tzOffsetMinutes) {
    const days = daysUntil(date, tzOffsetMinutes);
    return days === null ? null : Math.max(0, -days);
}

function addDays(date, amount) {
    const ms = toUTCDay(date) + amount * DAY_MS;
    return new Date(ms).toISOString().slice(0, 10);
}

function formatDate(date) {
    if (!isDateString(date)) return "--";
    const months = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
    const [y, m, d] = date.split("-");
    return `${d} ${months[Number(m) - 1]} ${y}`;
}

module.exports = {
    isDateString,
    isTimeString,
    optionalDate,
    requiredDate,
    todayString,
    daysUntil,
    daysSince,
    addDays,
    formatDate
};
