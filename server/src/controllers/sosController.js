const SosEvent = require("../models/SosEvent");
const EmergencyContact = require("../models/EmergencyContact");
const Notification = require("../models/Notification");
const Vehicle = require("../models/Vehicle");
const Garage = require("../models/Garage");
const env = require("../config/env");
const { resolveVehicle } = require("./vehicleController");
const { ApiError, asyncHandler, pick } = require("../utils/http");
const { notify } = require("../utils/notify");
const { distanceKm, boundingBox, effectiveAvailability } = require("../utils/schedule");

function cleanLocation(location) {
    if (!location || typeof location !== "object") return null;
    const latitude = Number(location.latitude ?? location.lat);
    const longitude = Number(location.longitude ?? location.lng);
    if (!Number.isFinite(latitude) || !Number.isFinite(longitude)) return null;
    const accuracy = Number(location.accuracy);
    return { latitude, longitude, accuracy: Number.isFinite(accuracy) ? accuracy : null };
}

// Approved garages near a point that take SOS calls and aren't closed.
async function nearbySosGarages(location) {
    const garages = await Garage.find({
        approvalStatus: "approved",
        acceptsSos: true,
        ...boundingBox(location.latitude, location.longitude, env.sosRadiusKm)
    });
    return garages
        .filter(g => effectiveAvailability(g) === "open")
        .map(g => ({ garage: g, distance: distanceKm(location.latitude, location.longitude, g.lat, g.lng) }))
        .filter(row => row.distance <= env.sosRadiusKm)
        .sort((a, b) => a.distance - b.distance);
}

/* ---------------- Customer ---------------- */

// GET /api/sos   -> { events, active }
exports.list = asyncHandler(async (req, res) => {
    const events = await SosEvent.find({ user: req.user._id }).sort({ createdAt: -1 });
    const active = events.find(e => SosEvent.ACTIVE.includes(e.status)) || null;
    res.json({ events, active });
});

// POST /api/sos
exports.create = asyncHandler(async (req, res) => {
    const data = pick(req.body, ["type", "details", "source"]);

    let vehicleInfo = { vehicle: null, vehicleName: "", vehicleNumber: "" };
    if (req.body.vehicle) {
        const { vehicleDoc } = await resolveVehicle(req.user._id, req.body.vehicle);
        vehicleInfo = { vehicle: vehicleDoc._id, vehicleName: vehicleDoc.name, vehicleNumber: vehicleDoc.number };
    } else {
        const active = await Vehicle.findOne({ user: req.user._id, active: true });
        if (active) vehicleInfo = { vehicle: active._id, vehicleName: active.name, vehicleNumber: active.number };
    }

    // One live request at a time: older ones are closed.
    await SosEvent.updateMany({ user: req.user._id, status: { $in: SosEvent.ACTIVE } }, { $set: { status: "Resolved", resolvedAt: new Date(), resolvedBy: "replaced" } });

    const location = cleanLocation(req.body.location);
    const event = await SosEvent.create({
        ...data,
        ...vehicleInfo,
        user: req.user._id,
        customerName: req.user.name,
        customerPhone: req.user.phone,
        location,
        status: "Searching"
    });

    // Alert nearby garages that accept SOS calls.
    let alerted = 0;
    if (location) {
        const nearby = await nearbySosGarages(location);
        alerted = nearby.length;
        event.notifiedGarages = nearby.map(n => n.garage._id);
        await event.save();
        await Promise.all(nearby.map(({ garage, distance }) => notify(garage.user, {
            type: "SOS",
            title: `🚨 SOS nearby: ${event.type}`,
            detail: `${distance.toFixed(1)} km away${event.vehicleName ? ` • ${event.vehicleName}` : ""}. Open SOS alerts to help.`,
            link: "/mechanic/sos"
        })));
    }

    await Notification.create({
        user: req.user._id,
        type: "Emergency SOS",
        title: "Emergency SOS",
        detail: location
            ? `Location captured at ${location.latitude.toFixed(5)}, ${location.longitude.toFixed(5)}. ${alerted ? `${alerted} nearby garage${alerted === 1 ? "" : "s"} alerted.` : "No garages nearby are taking SOS calls right now."}`
            : `${event.type} requested (location not shared, so nearby garages couldn't be alerted)`,
        link: "/sos"
    });

    res.status(201).json({
        message: location
            ? (alerted ? `SOS sent to ${alerted} nearby garage${alerted === 1 ? "" : "s"}.` : "SOS created. No garages nearby are taking SOS calls right now — call a contact or 112 if needed.")
            : "SOS created without location.",
        alerted,
        event
    });
});

// PATCH /api/sos/:id/cancel
exports.cancel = asyncHandler(async (req, res) => {
    const event = await SosEvent.findOne({ _id: req.params.id, user: req.user._id });
    if (!event) throw new ApiError(404, "SOS request not found.");
    if (!SosEvent.ACTIVE.includes(event.status)) throw new ApiError(400, "This request is no longer active.");
    const wasAssigned = event.status === "Assigned";
    event.status = "Cancelled";
    event.resolvedAt = new Date();
    event.resolvedBy = "customer";
    await event.save();
    if (wasAssigned) await notify(event.assignedMechanic, { type: "SOS", title: "SOS cancelled", detail: `${event.customerName || "The customer"} cancelled their SOS request.`, link: "/mechanic/sos" });
    res.json({ message: "SOS request cancelled.", event });
});

// PATCH /api/sos/:id/resolve  (customer says they're OK now)
exports.resolve = asyncHandler(async (req, res) => {
    const event = await SosEvent.findOne({ _id: req.params.id, user: req.user._id });
    if (!event) throw new ApiError(404, "SOS request not found.");
    if (!SosEvent.ACTIVE.includes(event.status)) throw new ApiError(400, "This request is no longer active.");
    event.status = "Resolved";
    event.resolvedAt = new Date();
    event.resolvedBy = "customer";
    await event.save();
    if (event.assignedMechanic) await notify(event.assignedMechanic, { type: "SOS", title: "SOS resolved", detail: `${event.customerName || "The customer"} marked their SOS as resolved. Thank you!`, link: "/mechanic/sos" });
    res.json({ message: "Glad you're sorted! SOS marked as resolved.", event });
});

// DELETE /api/sos/:id
exports.remove = asyncHandler(async (req, res) => {
    const event = await SosEvent.findOne({ _id: req.params.id, user: req.user._id });
    if (!event) throw new ApiError(404, "SOS request not found.");
    if (SosEvent.ACTIVE.includes(event.status)) throw new ApiError(400, "Cancel or resolve this request before deleting it.");
    await event.deleteOne();
    res.json({ message: "SOS request deleted." });
});

/* ---------------- Mechanic ---------------- */

// GET /api/mechanic/sos  -> nearby open requests + the ones I accepted
exports.mechanicList = asyncHandler(async (req, res) => {
    const garage = req.garage;
    const since = new Date(Date.now() - 6 * 60 * 60 * 1000);
    const open = garage.acceptsSos
        ? await SosEvent.find({ status: "Searching", createdAt: { $gte: since }, location: { $ne: null }, declinedGarages: { $ne: garage._id } }).sort({ createdAt: -1 }).limit(100)
        : [];
    const nearby = open
        .map(e => ({ event: e, distance: distanceKm(garage.lat, garage.lng, e.location.latitude, e.location.longitude) }))
        .filter(row => row.distance <= env.sosRadiusKm)
        .map(row => ({ ...row.event.toJSON(), distance: Number(row.distance.toFixed(2)), customerPhone: undefined }));

    const mine = await SosEvent.find({ assignedGarage: garage._id }).sort({ assignedAt: -1 }).limit(30);
    res.json({
        acceptsSos: garage.acceptsSos,
        radiusKm: env.sosRadiusKm,
        nearby,
        mine: mine.map(e => ({ ...e.toJSON(), distance: e.location ? Number(distanceKm(garage.lat, garage.lng, e.location.latitude, e.location.longitude).toFixed(2)) : null }))
    });
});

// POST /api/mechanic/sos/:id/accept   (first garage to accept gets it)
exports.mechanicAccept = asyncHandler(async (req, res) => {
    const garage = req.garage;
    const event = await SosEvent.findOneAndUpdate(
        { _id: req.params.id, status: "Searching" },
        { $set: { status: "Assigned", assignedGarage: garage._id, assignedMechanic: req.user._id, garageName: garage.garageName, garagePhone: garage.phone, assignedAt: new Date() } },
        { new: true }
    );
    if (!event) throw new ApiError(409, "Another garage already accepted this SOS, or it was cancelled.");
    await notify(event.user, {
        type: "SOS",
        title: `🚗 ${garage.garageName} is coming to help`,
        detail: `They accepted your SOS. Call them on ${garage.phone}.`,
        link: "/sos",
        email: true
    });
    res.json({ message: "You've accepted this SOS. The customer has been notified.", event });
});

// POST /api/mechanic/sos/:id/decline
exports.mechanicDecline = asyncHandler(async (req, res) => {
    await SosEvent.updateOne({ _id: req.params.id }, { $addToSet: { declinedGarages: req.garage._id } });
    res.json({ message: "Hidden from your list." });
});

// POST /api/mechanic/sos/:id/resolve
exports.mechanicResolve = asyncHandler(async (req, res) => {
    const event = await SosEvent.findOne({ _id: req.params.id, assignedGarage: req.garage._id });
    if (!event) throw new ApiError(404, "SOS request not found.");
    if (event.status !== "Assigned") throw new ApiError(400, "This request is no longer active.");
    event.status = "Resolved";
    event.resolvedAt = new Date();
    event.resolvedBy = "mechanic";
    await event.save();
    await notify(event.user, { type: "SOS", title: "SOS resolved", detail: `${req.garage.garageName} marked your emergency as resolved. Stay safe!`, link: "/sos" });
    res.json({ message: "Marked as resolved.", event });
});

/* ---------------- Emergency contacts ---------------- */

exports.listContacts = asyncHandler(async (req, res) => {
    const contacts = await EmergencyContact.find({ user: req.user._id }).sort({ createdAt: 1 });
    res.json({ contacts });
});

exports.createContact = asyncHandler(async (req, res) => {
    const contact = await EmergencyContact.create({ ...pick(req.body, ["name", "phone", "relation"]), user: req.user._id });
    res.status(201).json({ contact });
});

exports.removeContact = asyncHandler(async (req, res) => {
    const result = await EmergencyContact.deleteOne({ _id: req.params.id, user: req.user._id });
    if (!result.deletedCount) throw new ApiError(404, "Contact not found.");
    res.json({ message: "Contact removed." });
});
