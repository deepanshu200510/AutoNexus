/**
 * Customer bookings: request a garage with a strict or flexible time,
 * change the time while waiting, respond to a proposed time, cancel, review.
 */
const Booking = require("../models/Booking");
const Garage = require("../models/Garage");
const Reminder = require("../models/Reminder");
const env = require("../config/env");
const { resolveVehicle } = require("./vehicleController");
const { ApiError, asyncHandler } = require("../utils/http");
const { isDateString, isTimeString } = require("../utils/dates");
const { notify } = require("../utils/notify");
const { expireStaleBookings, refreshGarageRating, when } = require("../utils/bookingFlow");
const schedule = require("../utils/schedule");

const FINISHED = ["Completed", "Rejected", "Expired", "Cancelled"];

function readTimePrefs(body) {
    const { date, time } = body;
    if (!isDateString(date) || !isTimeString(time)) throw new ApiError(400, "Choose a valid date and time.");
    const timeMode = body.timeMode === "flexible" ? "flexible" : "strict";
    let flexMinutes = 0;
    if (timeMode === "flexible") {
        flexMinutes = Math.round(Number(body.flexMinutes) || 0);
        if (flexMinutes < 15 || flexMinutes > 60) throw new ApiError(400, "Flexible window must be between 15 and 60 minutes.");
    }
    return { date, time, timeMode, flexMinutes };
}

function readPoint(raw, { required = false, label = "location" } = {}) {
    if (!raw || raw.lat === undefined || raw.lng === undefined || raw.lat === "" || raw.lng === "") {
        if (required) throw new ApiError(400, `Please share your ${label} so the mechanic knows where to come.`);
        return null;
    }
    const lat = Number(raw.lat);
    const lng = Number(raw.lng);
    if (!Number.isFinite(lat) || !Number.isFinite(lng) || Math.abs(lat) > 90 || Math.abs(lng) > 180) throw new ApiError(400, `That ${label} isn't valid.`);
    return { lat, lng, address: String(raw.address || "").trim().slice(0, 200) };
}

async function findOwned(userId, id) {
    const booking = await Booking.findOne({ _id: id, user: userId });
    if (!booking) throw new ApiError(404, "Booking not found.");
    return booking;
}

async function activeJobs(garageId) {
    return Booking.find({ garage: garageId, status: { $in: schedule.ACTIVE_JOB_STATUSES } });
}

// Is there any workable start time in the customer's window?
async function assertBookable(garage, prefs, durationMins) {
    const status = schedule.effectiveAvailability(garage);
    if (status === "permanently_closed") throw new ApiError(400, "This garage has closed permanently.");
    const jobs = await activeJobs(garage._id);
    const found = schedule.firstFreeInWindow(garage, jobs, prefs.date, prefs.time, prefs.timeMode, prefs.flexMinutes, durationMins);
    if (!found) {
        const exact = schedule.checkSlot(garage, jobs, prefs.date, prefs.time, durationMins);
        throw new ApiError(409, prefs.timeMode === "flexible"
            ? "The garage has no free slot in that window. Try another time or widen the window."
            : exact.reason || "That time isn't available.");
    }
    return found;
}

// GET /api/bookings
exports.list = asyncHandler(async (req, res) => {
    await expireStaleBookings();
    const bookings = await Booking.find({ user: req.user._id }).sort({ createdAt: -1 });
    res.json({ bookings });
});

// POST /api/bookings   body: { garage, serviceId, vehicle, date, time, timeMode, flexMinutes, notes,
//                              serviceMode: "workshop"|"doorstep", serviceLocation?: {lat,lng,address}, customerLocation?: {lat,lng} }
exports.create = asyncHandler(async (req, res) => {
    const garage = await Garage.findOne({ _id: req.body.garage || req.body.mechanicId, approvalStatus: "approved" });
    if (!garage) throw new ApiError(404, "This garage isn't available for booking.");

    const service = garage.services.id(req.body.serviceId);
    if (!service || !service.active) throw new ApiError(400, "Please choose one of the garage's services.");

    const { vehicleDoc } = await resolveVehicle(req.user._id, req.body.vehicle, { required: true });
    const prefs = readTimePrefs(req.body);

    // Max one active booking per vehicle.
    const clash = await Booking.findOne({ user: req.user._id, vehicle: vehicleDoc._id, garage: { $ne: null }, status: { $in: Booking.ACTIVE_STATUSES } });
    if (clash) {
        throw new ApiError(409, `${vehicleDoc.name} already has an active booking with ${clash.mechanic}. Cancel or finish it first.`, { code: "VEHICLE_BUSY" });
    }

    // Where the work happens.
    const serviceMode = req.body.serviceMode === "doorstep" ? "doorstep" : "workshop";
    let serviceLocation = null;
    let customerLocation = readPoint(req.body.customerLocation);
    if (serviceMode === "doorstep") {
        if (!garage.offersDoorstep) throw new ApiError(400, `${garage.garageName} doesn't offer doorstep service. Choose "Visit the garage".`);
        serviceLocation = readPoint(req.body.serviceLocation, { required: true, label: "location" });
        if (!serviceLocation.address) throw new ApiError(400, "Add an address or landmark so the mechanic can find you.");
        customerLocation = customerLocation || { lat: serviceLocation.lat, lng: serviceLocation.lng, address: serviceLocation.address };
    } else if (!garage.offersWorkshop) {
        throw new ApiError(400, `${garage.garageName} only works at your location. Choose "Come to me".`);
    }
    const from = serviceLocation || customerLocation;
    const distanceKm = from ? Math.round(schedule.distanceKm(garage.lat, garage.lng, from.lat, from.lng) * 10) / 10 : null;
    if (serviceMode === "doorstep" && distanceKm > garage.serviceRadiusKm) {
        throw new ApiError(400, `That's ${distanceKm} km away. ${garage.garageName} travels up to ${garage.serviceRadiusKm} km.`);
    }

    await assertBookable(garage, prefs, service.durationMins);

    const booking = new Booking({
        user: req.user._id,
        garage: garage._id,
        mechanicUser: garage.user,
        mechanicId: String(garage._id),
        mechanic: garage.garageName,
        area: garage.address,
        garagePhone: garage.phone,
        serviceId: String(service._id),
        service: service.name,
        priceMin: service.priceMin,
        priceMax: service.priceMax,
        durationMins: service.durationMins,
        vehicle: vehicleDoc._id,
        vehicleName: vehicleDoc.label,
        customerName: req.user.name,
        customerPhone: req.user.phone,
        ...prefs,
        serviceMode,
        serviceLocation,
        customerLocation,
        distanceKm,
        doorstepFee: serviceMode === "doorstep" ? garage.doorstepFee : 0,
        notes: String(req.body.notes || "").slice(0, 1000),
        status: "Requested",
        expiresAt: new Date(Date.now() + env.requestTimeoutMinutes * 60000)
    });
    booking.log("Requested", "customer", prefs.timeMode === "flexible" ? `${when(prefs.date, prefs.time)} (±${prefs.flexMinutes} min)` : when(prefs.date, prefs.time));
    await booking.save();

    await notify(garage.user, {
        type: "Booking",
        title: `New ${serviceMode === "doorstep" ? "doorstep " : ""}request: ${service.name}`,
        detail: `${req.user.name} • ${vehicleDoc.label} • ${when(prefs.date, prefs.time)}${prefs.timeMode === "flexible" ? ` (±${prefs.flexMinutes} min)` : ""}${distanceKm !== null ? ` • ${distanceKm} km away` : ""}. Respond within ${env.requestTimeoutMinutes} minutes.`,
        link: "/mechanic/requests"
    });

    res.status(201).json({ message: `Request sent to ${garage.garageName}. They have ${env.requestTimeoutMinutes} minutes to respond.`, booking });
});

// PATCH /api/bookings/:id/time   body: { date, time, timeMode, flexMinutes }  (only while Requested)
exports.changeTime = asyncHandler(async (req, res) => {
    await expireStaleBookings();
    const booking = await findOwned(req.user._id, req.params.id);
    if (booking.status !== "Requested") throw new ApiError(400, "You can only change the time while the garage hasn't answered yet.");
    const garage = await Garage.findById(booking.garage);
    if (!garage) throw new ApiError(404, "Garage not found.");
    const prefs = readTimePrefs(req.body);
    await assertBookable(garage, prefs, booking.durationMins);

    booking.set({ ...prefs, expiresAt: new Date(Date.now() + env.requestTimeoutMinutes * 60000) });
    booking.log("Requested", "customer", `Time changed to ${when(prefs.date, prefs.time)}${prefs.timeMode === "flexible" ? ` (±${prefs.flexMinutes} min)` : ""}`);
    await booking.save();
    await notify(booking.mechanicUser, { type: "Booking", title: "Customer changed the requested time", detail: `${booking.customerName} • ${booking.service} • now ${when(prefs.date, prefs.time)}`, link: "/mechanic/requests" });
    res.json({ message: "Time updated.", booking });
});

// POST /api/bookings/:id/proposal   body: { accept: true|false }
exports.respondToProposal = asyncHandler(async (req, res) => {
    const booking = await findOwned(req.user._id, req.params.id);
    if (booking.status !== "TimeProposed") throw new ApiError(400, "There's no proposed time to respond to.");
    const garage = await Garage.findById(booking.garage);

    if (req.body.accept) {
        const slot = schedule.checkSlot(garage, await activeJobs(booking.garage), booking.proposedDate, booking.proposedTime, booking.durationMins);
        if (!slot.ok) throw new ApiError(409, `That time is no longer available (${slot.reason.toLowerCase()}) Please book again.`);
        booking.set({ status: "Accepted", confirmedDate: booking.proposedDate, confirmedTime: booking.proposedTime });
        booking.log("Accepted", "customer", `Accepted ${when(booking.proposedDate, booking.proposedTime)}`);
        await booking.save();
        await notify(booking.mechanicUser, { type: "Booking", title: "Proposed time accepted", detail: `${booking.customerName} will come on ${when(booking.proposedDate, booking.proposedTime)}.`, link: "/mechanic/schedule" });
        return res.json({ message: "Booking confirmed.", booking });
    }

    booking.set({ status: "Cancelled", cancelledBy: "customer", cancelReason: "Declined the proposed time" });
    booking.log("Cancelled", "customer", "Declined the proposed time");
    await booking.save();
    await notify(booking.mechanicUser, { type: "Booking", title: "Proposed time declined", detail: `${booking.customerName} declined the new time for ${booking.service}.`, link: "/mechanic/requests" });
    res.json({ message: "You declined the new time.", booking });
});

// POST /api/bookings/:id/cancel   body: { reason? }  (before work starts)
exports.cancel = asyncHandler(async (req, res) => {
    const booking = await findOwned(req.user._id, req.params.id);
    if (!["Requested", "TimeProposed", "Accepted", "OnTheWay"].includes(booking.status)) {
        throw new ApiError(400, booking.status === "InProgress" ? "Work has already started, so this booking can't be cancelled." : "This booking can't be cancelled.");
    }
    const reason = String(req.body.reason || "").trim().slice(0, 300);
    booking.set({ status: "Cancelled", cancelledBy: "customer", cancelReason: reason, expiresAt: null });
    booking.log("Cancelled", "customer", reason);
    await booking.save();
    await notify(booking.mechanicUser, { type: "Booking", title: "Booking cancelled by customer", detail: `${booking.customerName} cancelled ${booking.service} (${when(booking.confirmedDate || booking.date, booking.confirmedTime || booking.time)}).${reason ? ` Reason: ${reason}` : ""}`, link: "/mechanic/schedule" });
    res.json({ message: "Booking cancelled.", booking });
});

// POST /api/bookings/:id/review   body: { rating 1-5, comment }
exports.review = asyncHandler(async (req, res) => {
    const booking = await findOwned(req.user._id, req.params.id);
    if (booking.status !== "Completed") throw new ApiError(400, "You can review a booking once the garage marks it completed.");
    const rating = Number(req.body.rating);
    if (!Number.isInteger(rating) || rating < 1 || rating > 5) throw new ApiError(400, "Choose a rating from 1 to 5 stars.");
    const isNew = !booking.rating;
    booking.rating = rating;
    booking.review.comment = String(req.body.comment || "").trim().slice(0, 1000);
    booking.review.createdAt = booking.review.createdAt || new Date();
    await booking.save();
    if (booking.garage) await refreshGarageRating(booking.garage);
    if (isNew) await notify(booking.mechanicUser, { type: "Review", title: `New ${rating}★ review`, detail: `${booking.customerName}: ${booking.review.comment || "(no comment)"}`.slice(0, 160), link: "/mechanic/reviews" });
    res.json({ message: "Thanks for your review!", booking });
});

// DELETE /api/bookings/:id  (remove a finished booking from your history)
exports.remove = asyncHandler(async (req, res) => {
    const booking = await findOwned(req.user._id, req.params.id);
    if (!FINISHED.includes(booking.status)) throw new ApiError(400, "Cancel the booking first, then you can remove it.");
    if (booking.status === "Completed" && booking.rating) throw new ApiError(400, "Reviewed bookings stay in your history.");
    await booking.deleteOne();
    res.json({ message: "Booking removed from your history." });
});

// POST /api/bookings/:id/reminder   body: { date }  - "Set next service reminder" after a completed job
exports.followUpReminder = asyncHandler(async (req, res) => {
    const booking = await findOwned(req.user._id, req.params.id);
    if (booking.status !== "Completed") throw new ApiError(400, "You can set the next service reminder once this job is completed.");
    const date = String(req.body.date || "");
    if (!isDateString(date)) throw new ApiError(400, "Choose a valid date.");
    if (date <= schedule.localNow().date) throw new ApiError(400, "Pick a date in the future.");
    if (booking.followUpReminder) {
        const existing = await Reminder.findOne({ _id: booking.followUpReminder, user: req.user._id });
        if (existing) {
            existing.date = date;
            existing.completed = false;
            existing.notifiedAt = null;
            await existing.save();
            return res.json({ message: "Reminder moved.", reminder: existing, booking });
        }
    }
    const reminder = await Reminder.create({
        user: req.user._id,
        title: `Next service: ${booking.service}`.slice(0, 120),
        vehicle: booking.vehicle || null,
        vehicleName: booking.vehicleName || "",
        category: "Service",
        date,
        time: "09:00",
        notes: `Last done by ${booking.mechanic}${booking.completedAt ? ` on ${booking.completedAt.toISOString().slice(0, 10)}` : ""}.`,
        notify: true
    });
    booking.followUpReminder = reminder._id;
    await booking.save();
    res.status(201).json({ message: "Reminder set. You'll find it on the Reminders page.", reminder, booking });
});

// POST /api/bookings/:id/reminder/skip  - don't ask again for this booking
exports.skipFollowUp = asyncHandler(async (req, res) => {
    const booking = await findOwned(req.user._id, req.params.id);
    booking.followUpSkipped = true;
    await booking.save();
    res.json({ booking });
});
