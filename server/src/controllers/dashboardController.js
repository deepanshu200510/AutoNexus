const Vehicle = require("../models/Vehicle");
const Document = require("../models/Document");
const Booking = require("../models/Booking");
const Reminder = require("../models/Reminder");
const SosEvent = require("../models/SosEvent");
const { asyncHandler } = require("../utils/http");

// GET /api/dashboard - everything the dashboard needs in one request.
exports.summary = asyncHandler(async (req, res) => {
    const user = req.user._id;
    const [vehicles, documents, bookings, reminders, sosCount] = await Promise.all([
        Vehicle.find({ user }).sort({ createdAt: 1 }),
        Document.find({ user }).sort({ createdAt: -1 }),
        Booking.find({ user }).sort({ date: -1, time: -1, createdAt: -1 }),
        Reminder.find({ user }).sort({ date: 1, time: 1 }),
        SosEvent.countDocuments({ user })
    ]);
    res.json({ vehicles, documents, bookings, reminders, sosCount });
});
