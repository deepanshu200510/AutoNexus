const Reminder = require("../models/Reminder");
const { resolveVehicle } = require("./vehicleController");
const { ApiError, asyncHandler, pick } = require("../utils/http");

const FIELDS = ["title", "category", "date", "time", "notes", "notify"];

async function findOwned(userId, id) {
    const reminder = await Reminder.findOne({ _id: id, user: userId });
    if (!reminder) throw new ApiError(404, "Reminder not found.");
    return reminder;
}

// GET /api/reminders
exports.list = asyncHandler(async (req, res) => {
    const reminders = await Reminder.find({ user: req.user._id }).sort({ completed: 1, date: 1, time: 1 });
    res.json({ reminders });
});

// POST /api/reminders
exports.create = asyncHandler(async (req, res) => {
    const { vehicle, vehicleName } = await resolveVehicle(req.user._id, req.body.vehicle, { required: true });
    const reminder = await Reminder.create({ ...pick(req.body, FIELDS), user: req.user._id, vehicle, vehicleName });
    res.status(201).json({ message: "Reminder saved.", reminder });
});

// PUT /api/reminders/:id
exports.update = asyncHandler(async (req, res) => {
    const reminder = await findOwned(req.user._id, req.params.id);
    const data = pick(req.body, FIELDS);

    if ("vehicle" in req.body) {
        Object.assign(data, await resolveVehicle(req.user._id, req.body.vehicle, { required: true }));
        delete data.vehicleDoc;
    }
    // Moving the due date/time re-arms the browser notification.
    if ((data.date && data.date !== reminder.date) || (data.time && data.time !== reminder.time)) {
        data.notifiedAt = null;
    }

    reminder.set(data);
    await reminder.save();
    res.json({ message: "Reminder updated.", reminder });
});

// PATCH /api/reminders/:id/complete   body: { completed: true|false }
exports.setCompleted = asyncHandler(async (req, res) => {
    const reminder = await findOwned(req.user._id, req.params.id);
    reminder.completed = req.body.completed !== false;
    await reminder.save();
    res.json({ reminder });
});

// PATCH /api/reminders/:id/notified
// The browser "claims" a reminder before showing its notification. Only the
// first claim succeeds (atomic update), so two open tabs or devices never
// show the same alert twice.
exports.markNotified = asyncHandler(async (req, res) => {
    const claimed = await Reminder.findOneAndUpdate(
        { _id: req.params.id, user: req.user._id, notifiedAt: null },
        { $set: { notifiedAt: new Date() } },
        { new: true }
    );
    if (claimed) return res.json({ claimed: true, reminder: claimed });
    const reminder = await findOwned(req.user._id, req.params.id);
    res.json({ claimed: false, reminder });
});

// DELETE /api/reminders/:id
exports.remove = asyncHandler(async (req, res) => {
    const reminder = await findOwned(req.user._id, req.params.id);
    await reminder.deleteOne();
    res.json({ message: "Reminder deleted." });
});
