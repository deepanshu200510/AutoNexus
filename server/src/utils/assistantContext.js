/**
 * Collects what the assistant needs to know about one user: vehicles (with
 * health), active bookings, recent completed jobs, upcoming reminders and
 * documents that expire soon. Used by both the built-in bot and Gemini.
 */
const Vehicle = require("../models/Vehicle");
const Booking = require("../models/Booking");
const Reminder = require("../models/Reminder");
const Document = require("../models/Document");
const { computeVehicleHealth } = require("./health");
const { daysUntil, addDays, todayString, formatDate } = require("./dates");

const ACTIVE = ["Requested", "TimeProposed", "Accepted", "OnTheWay", "InProgress"];

async function loadContext(user, tz) {
    const today = todayString(tz);
    const [vehicleDocs, bookingDocs, doneDocs, reminderDocs, documentDocs] = await Promise.all([
        Vehicle.find({ user: user._id }).sort({ createdAt: 1 }),
        Booking.find({ user: user._id, status: { $in: ACTIVE } }).sort({ confirmedDate: 1, date: 1 }).limit(10),
        Booking.find({ user: user._id, status: "Completed" }).sort({ completedAt: -1 }).limit(5),
        Reminder.find({ user: user._id, completed: false, date: { $gte: addDays(today, -30) } }).sort({ date: 1 }).limit(10),
        Document.find({ user: user._id }).sort({ expiry: 1 }).limit(30)
    ]);
    const vehicles = vehicleDocs.map(v => v.toJSON());
    const whenKey = b => `${b.confirmedDate || b.date} ${b.confirmedTime || b.time}`;
    return {
        tz,
        userName: user.name || "",
        city: user.location || "",
        vehicles,
        vehicle: vehicles.find(v => v.active) || vehicles[0] || null,
        bookings: bookingDocs.map(b => b.toJSON()).sort((a, b) => whenKey(a).localeCompare(whenKey(b))),
        recentDone: doneDocs.map(b => b.toJSON()),
        reminders: reminderDocs.map(r => r.toJSON()),
        documents: documentDocs.map(d => d.toJSON())
    };
}

/** Short plain-text profile for the AI's instructions (no emails, no exact address). */
function describeForAi(ctx) {
    const lines = [];
    lines.push(`Today: ${todayString(ctx.tz)}. User's first name: ${(ctx.userName || "").split(" ")[0] || "unknown"}. City: ${ctx.city || "unknown"}.`);
    if (!ctx.vehicles.length) lines.push("Vehicles: none added yet.");
    ctx.vehicles.forEach(v => {
        const h = computeVehicleHealth(v, ctx.tz);
        const ins = v.insurance ? daysUntil(v.insurance, ctx.tz) : null;
        lines.push(`Vehicle${v.active ? " (active)" : ""}: ${v.name} ${v.number || ""}, ${v.fuel || ""}, ${Number(v.mileage || 0)} km. ` +
            `Last service: ${v.lastServiceDate ? formatDate(v.lastServiceDate) : "unknown"}${v.lastServiceMileage ? ` at ${v.lastServiceMileage} km` : ""}. ` +
            `Insurance expiry: ${v.insurance ? `${formatDate(v.insurance)} (${ins < 0 ? `expired ${-ins} days ago` : `in ${ins} days`})` : "unknown"}. ` +
            `Tyres changed: ${v.tyresChangedDate ? formatDate(v.tyresChangedDate) : "unknown"}. Brakes changed: ${v.brakesChangedDate ? formatDate(v.brakesChangedDate) : "unknown"}. ` +
            `Battery changed: ${v.batteryChangedDate ? formatDate(v.batteryChangedDate) : "unknown"}. Health score: ${h.overall}% (engine ${h.engine}, battery ${h.battery}, tyres ${h.tyre}, brakes ${h.brake}).`);
    });
    if (ctx.bookings.length) ctx.bookings.slice(0, 5).forEach(b => lines.push(`Active booking: ${b.service} at ${b.mechanic}, ${formatDate(b.confirmedDate || b.date)} ${b.confirmedTime || b.time}, status ${b.status}${b.serviceMode === "doorstep" ? ", doorstep" : ""}.`));
    else lines.push("Active bookings: none.");
    ctx.recentDone.slice(0, 3).forEach(b => lines.push(`Past service: ${b.service} at ${b.mechanic} on ${formatDate(b.confirmedDate || b.date)}, paid ₹${b.amount || 0}.`));
    ctx.reminders.slice(0, 5).forEach(r => lines.push(`Reminder: ${r.title} on ${formatDate(r.date)}.`));
    ctx.documents.filter(d => d.expiry && daysUntil(d.expiry, ctx.tz) <= 60).slice(0, 5)
        .forEach(d => lines.push(`Document: ${d.name} (${d.category}) expires ${formatDate(d.expiry)}.`));
    return lines.join("\n");
}

module.exports = { loadContext, describeForAi };
