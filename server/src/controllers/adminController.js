/**
 * Admin panel: review garage applications, suspend garages, block users.
 * Every route here is behind requireRole("admin").
 */
const Garage = require("../models/Garage");
const User = require("../models/User");
const Booking = require("../models/Booking");
const SosEvent = require("../models/SosEvent");
const { ApiError, asyncHandler } = require("../utils/http");
const { sendStoredFile } = require("../utils/files");
const { notify } = require("../utils/notify");

function escapeRegex(text) {
    return String(text).replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

// GET /api/admin/stats
exports.stats = asyncHandler(async (req, res) => {
    const [customers, mechanics, pending, approved, suspended, bookings, completed, activeSos] = await Promise.all([
        User.countDocuments({ role: "customer", emailVerified: true }),
        User.countDocuments({ role: "mechanic", emailVerified: true }),
        Garage.countDocuments({ approvalStatus: "pending" }),
        Garage.countDocuments({ approvalStatus: "approved" }),
        Garage.countDocuments({ approvalStatus: "suspended" }),
        Booking.countDocuments({}),
        Booking.countDocuments({ status: "Completed" }),
        SosEvent.countDocuments({ status: { $in: SosEvent.ACTIVE } })
    ]);
    const recent = await Garage.find({ approvalStatus: "pending" }).sort({ submittedAt: 1 }).limit(5);
    res.json({ stats: { customers, mechanics, pending, approved, suspended, bookings, completed, activeSos }, pending: recent });
});

// GET /api/admin/garages?status=pending&q=
exports.listGarages = asyncHandler(async (req, res) => {
    const filter = {};
    if (["pending", "approved", "rejected", "suspended"].includes(req.query.status)) filter.approvalStatus = req.query.status;
    if (req.query.q) {
        const re = new RegExp(escapeRegex(req.query.q), "i");
        filter.$or = [{ garageName: re }, { ownerName: re }, { city: re }, { address: re }, { phone: re }];
    }
    const garages = await Garage.find(filter).sort({ approvalStatus: 1, submittedAt: -1 }).populate("user", "name email phone status createdAt");
    res.json({ garages });
});

async function findGarage(id) {
    const garage = await Garage.findById(id).populate("user", "name email phone status createdAt");
    if (!garage) throw new ApiError(404, "Garage not found.");
    return garage;
}

// GET /api/admin/garages/:id
exports.getGarage = asyncHandler(async (req, res) => {
    const garage = await findGarage(req.params.id);
    const bookingCount = await Booking.countDocuments({ garage: garage._id });
    res.json({ garage, bookingCount });
});

// GET /api/admin/garages/:id/files/:fileId
exports.garageFile = asyncHandler(async (req, res) => {
    const garage = await Garage.findById(req.params.id);
    const file = garage && (garage.photos.id(req.params.fileId) || garage.documents.id(req.params.fileId));
    if (!file) throw new ApiError(404, "File not found.");
    await sendStoredFile(res, file, Boolean(req.query.download));
});

function review(garage, adminId, status) {
    garage.approvalStatus = status;
    garage.reviewedAt = new Date();
    garage.reviewedBy = adminId;
}

// POST /api/admin/garages/:id/approve
exports.approve = asyncHandler(async (req, res) => {
    const garage = await findGarage(req.params.id);
    if (!["pending", "rejected"].includes(garage.approvalStatus)) throw new ApiError(400, `This garage is already ${garage.approvalStatus}.`);
    review(garage, req.user._id, "approved");
    garage.rejectionReason = "";
    await garage.save();
    await notify(garage.user._id, {
        type: "Garage",
        title: "Your garage is approved 🎉",
        detail: `${garage.garageName} is now live on AutoNexus. Add your services and working hours to start getting bookings.`,
        link: "/mechanic",
        email: true
    });
    res.json({ message: `${garage.garageName} approved.`, garage });
});

// POST /api/admin/garages/:id/reject   body: { reason }
exports.reject = asyncHandler(async (req, res) => {
    const garage = await findGarage(req.params.id);
    if (garage.approvalStatus !== "pending") throw new ApiError(400, "Only pending applications can be rejected.");
    const reason = String(req.body.reason || "").trim();
    if (reason.length < 5) throw new ApiError(400, "Tell the mechanic why, so they can fix it and resubmit.");
    review(garage, req.user._id, "rejected");
    garage.rejectionReason = reason.slice(0, 500);
    await garage.save();
    await notify(garage.user._id, {
        type: "Garage",
        title: "Your garage application needs changes",
        detail: `Reason: ${garage.rejectionReason}. Update your application and resubmit it.`,
        link: "/mechanic",
        email: true
    });
    res.json({ message: "Application rejected.", garage });
});

// POST /api/admin/garages/:id/suspend   body: { reason }
exports.suspend = asyncHandler(async (req, res) => {
    const garage = await findGarage(req.params.id);
    if (garage.approvalStatus !== "approved") throw new ApiError(400, "Only approved garages can be suspended.");
    const reason = String(req.body.reason || "").trim();
    if (reason.length < 5) throw new ApiError(400, "Please give a reason.");
    review(garage, req.user._id, "suspended");
    garage.suspendedReason = reason.slice(0, 500);
    await garage.save();

    // Customers with pending/upcoming bookings are told straight away.
    const active = await Booking.find({ garage: garage._id, status: { $in: ["Requested", "TimeProposed", "Accepted"] } });
    for (const b of active) {
        b.status = b.status === "Accepted" ? "Cancelled" : "Rejected";
        b.cancelledBy = "admin";
        b.rejectionReason = "This garage is currently unavailable on AutoNexus.";
        b.cancelReason = b.rejectionReason;
        b.log(b.status, "admin", b.rejectionReason);
        await b.save();
        await notify(b.user, { type: "Booking", title: `${garage.garageName} is unavailable`, detail: "Your booking was cancelled. Please choose another garage.", link: "/mechanics", email: true });
    }

    await notify(garage.user._id, { type: "Garage", title: "Your garage has been suspended", detail: `Reason: ${garage.suspendedReason}. Contact support to resolve this.`, link: "/mechanic", email: true });
    res.json({ message: `${garage.garageName} suspended.${active.length ? ` ${active.length} booking(s) cancelled.` : ""}`, garage });
});

// POST /api/admin/garages/:id/reactivate
exports.reactivate = asyncHandler(async (req, res) => {
    const garage = await findGarage(req.params.id);
    if (garage.approvalStatus !== "suspended") throw new ApiError(400, "This garage isn't suspended.");
    review(garage, req.user._id, "approved");
    garage.suspendedReason = "";
    await garage.save();
    await notify(garage.user._id, { type: "Garage", title: "Your garage is active again", detail: `${garage.garageName} is visible to customers again.`, link: "/mechanic", email: true });
    res.json({ message: `${garage.garageName} reactivated.`, garage });
});

// GET /api/admin/users?role=customer&q=
exports.listUsers = asyncHandler(async (req, res) => {
    const filter = { role: { $in: ["customer", "mechanic"] }, emailVerified: true };
    if (["customer", "mechanic"].includes(req.query.role)) filter.role = req.query.role;
    if (req.query.status === "blocked") filter.status = "blocked";
    if (req.query.q) {
        const re = new RegExp(escapeRegex(req.query.q), "i");
        filter.$or = [{ name: re }, { email: re }, { phone: re }, { location: re }];
    }
    const users = await User.find(filter).sort({ createdAt: -1 }).limit(500);
    const counts = await Booking.aggregate([{ $group: { _id: "$user", count: { $sum: 1 } } }]);
    const byUser = new Map(counts.map(c => [String(c._id), c.count]));
    res.json({ users: users.map(u => ({ ...u.toJSON(), bookings: byUser.get(String(u._id)) || 0 })) });
});

// POST /api/admin/users/:id/block   body: { reason }
exports.blockUser = asyncHandler(async (req, res) => {
    const user = await User.findById(req.params.id);
    if (!user || user.role === "admin") throw new ApiError(404, "User not found.");
    user.status = "blocked";
    user.blockedReason = String(req.body.reason || "").trim().slice(0, 300);
    user.tokenVersion = (user.tokenVersion || 0) + 1; // signs them out everywhere
    await user.save();
    res.json({ message: `${user.name} blocked.`, user });
});

// POST /api/admin/users/:id/unblock
exports.unblockUser = asyncHandler(async (req, res) => {
    const user = await User.findById(req.params.id);
    if (!user || user.role === "admin") throw new ApiError(404, "User not found.");
    user.status = "active";
    user.blockedReason = "";
    await user.save();
    res.json({ message: `${user.name} unblocked.`, user });
});
