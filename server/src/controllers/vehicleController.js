const Vehicle = require("../models/Vehicle");
const { ApiError, asyncHandler, pick } = require("../utils/http");

const FIELDS = [
    "name", "number", "fuel", "insurance", "mileage",
    "lastServiceDate", "lastServiceMileage",
    "tyresChangedDate", "brakesChangedDate", "batteryChangedDate"
];

function clean(body) {
    const data = pick(body, FIELDS);
    ["mileage", "lastServiceMileage"].forEach(key => {
        if (!(key in data)) return;
        if (data[key] === "" || data[key] === null) data[key] = key === "mileage" ? undefined : null;
        else data[key] = Number(data[key]);
    });
    if (typeof data.name === "string") data.name = data.name.trim();
    if (typeof data.number === "string") data.number = data.number.trim().toUpperCase();
    return data;
}

async function findOwned(userId, id) {
    const vehicle = await Vehicle.findOne({ _id: id, user: userId });
    if (!vehicle) throw new ApiError(404, "Vehicle not found.");
    return vehicle;
}

// Makes `id` the only active vehicle for this user.
async function makeActive(userId, id) {
    await Vehicle.updateMany({ user: userId, _id: { $ne: id } }, { $set: { active: false } });
    await Vehicle.updateOne({ user: userId, _id: id }, { $set: { active: true } });
}

// GET /api/vehicles
exports.list = asyncHandler(async (req, res) => {
    const vehicles = await Vehicle.find({ user: req.user._id }).sort({ createdAt: 1 });
    res.json({ vehicles });
});

// POST /api/vehicles
exports.create = asyncHandler(async (req, res) => {
    const vehicle = new Vehicle({ ...clean(req.body), user: req.user._id });
    await vehicle.save();
    // A newly added vehicle becomes the active one (same as before).
    await makeActive(req.user._id, vehicle._id);
    vehicle.active = true;
    res.status(201).json({ message: "Vehicle added successfully.", vehicle });
});

// PUT /api/vehicles/:id
exports.update = asyncHandler(async (req, res) => {
    const vehicle = await findOwned(req.user._id, req.params.id);
    vehicle.set(clean(req.body));
    const renamed = vehicle.isModified("name") || vehicle.isModified("number");
    await vehicle.save();

    // Keep the saved vehicle name on related records in step with a rename
    // (the old app matched records by name, so renaming orphaned them).
    if (renamed) {
        const scope = { user: req.user._id, vehicle: vehicle._id };
        const Document = require("../models/Document");
        const Reminder = require("../models/Reminder");
        const Booking = require("../models/Booking");
        await Promise.all([
            Document.updateMany(scope, { $set: { vehicleName: vehicle.name } }),
            Reminder.updateMany(scope, { $set: { vehicleName: vehicle.name } }),
            Booking.updateMany(scope, { $set: { vehicleName: vehicle.label } })
        ]);
    }
    res.json({ message: "Vehicle updated.", vehicle });
});

// PATCH /api/vehicles/:id/activate
exports.activate = asyncHandler(async (req, res) => {
    const vehicle = await findOwned(req.user._id, req.params.id);
    await makeActive(req.user._id, vehicle._id);
    const vehicles = await Vehicle.find({ user: req.user._id }).sort({ createdAt: 1 });
    res.json({ vehicles });
});

// DELETE /api/vehicles/:id
exports.remove = asyncHandler(async (req, res) => {
    const vehicle = await findOwned(req.user._id, req.params.id);
    await vehicle.deleteOne();

    // If the active vehicle was removed, the oldest remaining one takes over.
    if (vehicle.active) {
        const next = await Vehicle.findOne({ user: req.user._id }).sort({ createdAt: 1 });
        if (next) await makeActive(req.user._id, next._id);
    }
    // Documents/reminders/bookings keep their saved vehicle name, so history isn't lost.
    res.json({ message: "Vehicle removed." });
});

// Helper used by other controllers: validates a vehicle id belongs to the user
// and returns { vehicle, vehicleName } to store on the related record.
exports.resolveVehicle = async function resolveVehicle(userId, vehicleId, { required = false } = {}) {
    if (!vehicleId) {
        if (required) throw new ApiError(400, "Please select a vehicle.");
        return { vehicle: null, vehicleName: "" };
    }
    const vehicle = await Vehicle.findOne({ _id: vehicleId, user: userId });
    if (!vehicle) throw new ApiError(400, "Selected vehicle was not found in your garage.");
    return { vehicle: vehicle._id, vehicleName: vehicle.name, vehicleDoc: vehicle };
};
