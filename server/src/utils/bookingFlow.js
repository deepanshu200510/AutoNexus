/**
 * Shared booking helpers: expiry, status changes + notifications, ratings.
 */
const Booking = require("../models/Booking");
const Garage = require("../models/Garage");
const env = require("../config/env");
const { notify } = require("./notify");
const { formatDate } = require("./dates");
const { toMinutes } = require("./schedule");

function to12h(hhmm) {
    const mins = toMinutes(hhmm);
    if (mins === null) return hhmm || "";
    const h = Math.floor(mins / 60);
    const m = mins % 60;
    return `${String(h % 12 || 12).padStart(2, "0")}:${String(m).padStart(2, "0")} ${h >= 12 ? "PM" : "AM"}`;
}

function when(date, time) {
    return `${formatDate(date)}, ${to12h(time)}`;
}

/** Marks unanswered requests as Expired (called every minute and before lists load). */
async function expireStaleBookings() {
    const stale = await Booking.find({ status: "Requested", expiresAt: { $ne: null, $lte: new Date() } }).limit(200);
    for (const booking of stale) {
        // Guard against two runs racing: only expire if still Requested.
        const updated = await Booking.findOneAndUpdate(
            { _id: booking._id, status: "Requested" },
            {
                $set: { status: "Expired", cancelledBy: "system" },
                $push: { timeline: { status: "Expired", by: "system", note: `No response within ${env.requestTimeoutMinutes} minutes`, at: new Date() } }
            },
            { new: true }
        );
        if (updated) {
            await notify(updated.user, {
                type: "Booking",
                title: `${updated.mechanic} didn't respond`,
                detail: `Your ${updated.service} request expired. Try another nearby garage.`,
                link: "/mechanics",
                email: true
            });
            await notify(updated.mechanicUser, {
                type: "Booking",
                title: "A request expired",
                detail: `${updated.customerName || "A customer"}'s ${updated.service} request expired before you responded.`,
                link: "/mechanic/requests"
            });
        }
    }
    return stale.length;
}

/** Recalculates a garage's average rating from its reviewed bookings. */
async function refreshGarageRating(garageId) {
    const rated = await Booking.find({ garage: garageId, status: "Completed", rating: { $ne: null }, "review.hidden": { $ne: true } }).select("rating");
    const total = rated.reduce((sum, b) => sum + b.rating, 0);
    const avg = rated.length ? total / rated.length : 0;
    await Garage.updateOne({ _id: garageId }, { $set: { ratingAvg: Math.round(avg * 10) / 10, ratingCount: rated.length } });
}

module.exports = { expireStaleBookings, refreshGarageRating, to12h, when };
