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
const { refreshGarageRating } = require("../utils/bookingFlow");
const Vehicle = require("../models/Vehicle");
const ContactMessage = require("../models/ContactMessage");
const env = require("../config/env");

const DAY = 86400000;
const localDay = d => new Date(new Date(d).getTime() + env.businessUtcOffsetMinutes * 60000).toISOString().slice(0, 10);

function escapeRegex(text) {
    return String(text).replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

// GET /api/admin/stats  - everything the admin overview needs in one request
exports.stats = asyncHandler(async (req, res) => {
    const days = Math.min(Math.max(Number(req.query.days) || 14, 7), 90);
    const since = new Date(Date.now() - (days - 1) * DAY);
    since.setUTCHours(0, 0, 0, 0);

    const [customers, mechanics, blocked, garagesAll, bookingsAll, activeSos, recentUsers, recentSos, recentBookings, unreadMessages] = await Promise.all([
        User.countDocuments({ role: "customer", emailVerified: true }),
        User.countDocuments({ role: "mechanic", emailVerified: true }),
        User.countDocuments({ role: { $ne: "admin" }, status: "blocked" }),
        Garage.find({}).select("garageName ownerName city lat lng approvalStatus availability closedUntil offersWorkshop offersDoorstep serviceRadiusKm ratingAvg ratingCount completedJobs submittedAt workingHours holidays"),
        Booking.find({}).select("status amount serviceMode createdAt completedAt garage mechanic service customerName"),
        SosEvent.countDocuments({ status: { $in: SosEvent.ACTIVE } }),
        User.find({ role: { $ne: "admin" }, emailVerified: true }).sort({ createdAt: -1 }).limit(8).select("name role createdAt"),
        SosEvent.find({}).sort({ createdAt: -1 }).limit(6).select("type status customerName garageName createdAt"),
        Booking.find({}).sort({ updatedAt: -1 }).limit(10).select("status mechanic service customerName updatedAt serviceMode"),
        ContactMessage.countDocuments({ read: false, archived: { $ne: true } })
    ]);

    const count = (list, fn) => list.filter(fn).length;
    const completed = bookingsAll.filter(b => b.status === "Completed");
    const revenue = completed.reduce((sum, b) => sum + (b.amount || 0), 0);

    // Daily series: new bookings, completed, revenue, sign-ups
    const series = [];
    for (let i = 0; i < days; i++) series.push({ date: localDay(since.getTime() + i * DAY), bookings: 0, completed: 0, revenue: 0, signups: 0 });
    const byDate = new Map(series.map(r => [r.date, r]));
    bookingsAll.forEach(b => {
        const r = byDate.get(localDay(b.createdAt));
        if (r) r.bookings += 1;
        if (b.status === "Completed" && b.completedAt) {
            const c = byDate.get(localDay(b.completedAt));
            if (c) { c.completed += 1; c.revenue += b.amount || 0; }
        }
    });
    const signups = await User.find({ role: { $ne: "admin" }, createdAt: { $gte: since } }).select("createdAt");
    signups.forEach(u => { const r = byDate.get(localDay(u.createdAt)); if (r) r.signups += 1; });

    const statusBreakdown = Booking.STATUSES.map(status => ({ status, count: count(bookingsAll, b => b.status === status) })).filter(r => r.count);

    const approvedGarages = garagesAll.filter(g => g.approvalStatus === "approved");
    const cityMap = new Map();
    approvedGarages.forEach(g => { const c = g.city || "Unknown"; cityMap.set(c, (cityMap.get(c) || 0) + 1); });

    const topGarages = approvedGarages
        .map(g => ({ id: g.id, name: g.garageName, city: g.city, rating: g.ratingCount ? g.ratingAvg : null, ratingCount: g.ratingCount, jobs: count(completed, b => String(b.garage) === g.id), revenue: completed.filter(b => String(b.garage) === g.id).reduce((s2, b) => s2 + (b.amount || 0), 0) }))
        .sort((x, y) => y.jobs - x.jobs || (y.rating || 0) - (x.rating || 0))
        .slice(0, 5);

    // Live activity feed (newest first)
    const activity = [
        ...recentBookings.map(b => ({ kind: "booking", at: b.updatedAt, title: `${b.customerName || "Customer"} · ${b.service}`, detail: `${b.mechanic}${b.serviceMode === "doorstep" ? " (doorstep)" : ""}`, status: b.status })),
        ...recentUsers.map(u => ({ kind: "signup", at: u.createdAt, title: `${u.name} joined`, detail: u.role === "mechanic" ? "Mechanic account" : "Customer account" })),
        ...recentSos.map(e => ({ kind: "sos", at: e.createdAt, title: `SOS: ${e.type}`, detail: `${e.customerName || "Customer"}${e.garageName ? ` → ${e.garageName}` : ""}`, status: e.status })),
        ...garagesAll.filter(g => g.approvalStatus === "pending").map(g => ({ kind: "application", at: g.submittedAt, title: `${g.garageName} applied`, detail: g.city || "", status: "pending" }))
    ].sort((x, y) => new Date(y.at) - new Date(x.at)).slice(0, 14);

    const live = g => { const { liveStatus } = require("../utils/schedule"); return liveStatus(g); };
    const pendingList = garagesAll.filter(g => g.approvalStatus === "pending").sort((x, y) => x.submittedAt - y.submittedAt).slice(0, 5);

    res.json({
        stats: {
            customers, mechanics, blocked,
            pending: count(garagesAll, g => g.approvalStatus === "pending"),
            approved: approvedGarages.length,
            rejected: count(garagesAll, g => g.approvalStatus === "rejected"),
            suspended: count(garagesAll, g => g.approvalStatus === "suspended"),
            onlineNow: count(approvedGarages, g => live(g).open),
            providerTypes: {
                garage: count(approvedGarages, g => g.offersWorkshop && !g.offersDoorstep),
                mobile: count(approvedGarages, g => !g.offersWorkshop && g.offersDoorstep),
                both: count(approvedGarages, g => g.offersWorkshop && g.offersDoorstep)
            },
            bookings: bookingsAll.length,
            activeBookings: count(bookingsAll, b => Booking.ACTIVE_STATUSES.includes(b.status)),
            completed: completed.length,
            doorstepBookings: count(bookingsAll, b => b.serviceMode === "doorstep"),
            revenue,
            completionRate: bookingsAll.length ? Math.round((completed.length / bookingsAll.length) * 100) : 0,
            activeSos,
            unreadMessages
        },
        series,
        statusBreakdown,
        cities: [...cityMap.entries()].map(([city, n]) => ({ city, garages: n })).sort((x, y) => y.garages - x.garages).slice(0, 6),
        topGarages,
        activity,
        mapPoints: garagesAll.map(g => ({ id: g.id, name: g.garageName, city: g.city, lat: g.lat, lng: g.lng, status: g.approvalStatus, online: g.approvalStatus === "approved" && live(g).open, type: g.providerType, radius: g.offersDoorstep ? g.serviceRadiusKm : 0 })),
        pending: pendingList
    });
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
    const bookings = await Booking.find({ garage: garage._id }).sort({ createdAt: -1 });
    const completed = bookings.filter(b => b.status === "Completed");
    const byStatus = {};
    bookings.forEach(b => { byStatus[b.status] = (byStatus[b.status] || 0) + 1; });
    res.json({
        garage,
        bookingCount: bookings.length,
        summary: {
            byStatus,
            revenue: completed.reduce((sum, b) => sum + (b.amount || 0), 0),
            doorstep: bookings.filter(b => b.serviceMode === "doorstep").length,
            acceptanceRate: bookings.length ? Math.round((bookings.filter(b => !["Rejected", "Expired"].includes(b.status)).length / bookings.length) * 100) : null
        },
        recentBookings: bookings.slice(0, 8),
        reviews: completed.filter(b => b.rating).slice(0, 10)
    });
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
    const garages = await Garage.find({ user: { $in: users.filter(u => u.role === "mechanic").map(u => u._id) } }).select("user garageName approvalStatus offersWorkshop offersDoorstep");
    const byOwner = new Map(garages.map(g => [String(g.user), g]));
    res.json({
        users: users.map(u => {
            const g = byOwner.get(String(u._id));
            return { ...u.toJSON(), bookings: byUser.get(String(u._id)) || 0, garage: g ? { id: g.id, name: g.garageName, status: g.approvalStatus, type: g.providerType } : null };
        })
    });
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


/* ---------------- Users: detail ---------------- */

// GET /api/admin/users/:id
exports.getUser = asyncHandler(async (req, res) => {
    const user = await User.findById(req.params.id);
    if (!user || user.role === "admin") throw new ApiError(404, "User not found.");
    const [vehicles, bookings, sos, garage] = await Promise.all([
        Vehicle.find({ user: user._id }).select("name number type fuel"),
        Booking.find(user.role === "mechanic" ? { mechanicUser: user._id } : { user: user._id }).sort({ createdAt: -1 }).limit(20),
        SosEvent.countDocuments({ user: user._id }),
        user.role === "mechanic" ? Garage.findOne({ user: user._id }).select("garageName approvalStatus city") : null
    ]);
    res.json({ user, vehicles, bookings, sosCount: sos, garage });
});

/* ---------------- Bookings ---------------- */

// GET /api/admin/bookings?status=&mode=&q=&from=&to=
exports.listBookings = asyncHandler(async (req, res) => {
    const filter = {};
    if (req.query.status === "active") filter.status = { $in: Booking.ACTIVE_STATUSES };
    else if (Booking.STATUSES.includes(req.query.status)) filter.status = req.query.status;
    if (["workshop", "doorstep"].includes(req.query.mode)) filter.serviceMode = req.query.mode;
    if (req.query.from || req.query.to) {
        filter.date = {};
        if (req.query.from) filter.date.$gte = String(req.query.from);
        if (req.query.to) filter.date.$lte = String(req.query.to);
    }
    if (req.query.q) {
        const re = new RegExp(escapeRegex(req.query.q), "i");
        filter.$or = [{ customerName: re }, { mechanic: re }, { service: re }, { vehicleName: re }, { customerPhone: re }];
    }
    const bookings = await Booking.find(filter).sort({ createdAt: -1 }).limit(500);
    res.json({ bookings });
});

// POST /api/admin/bookings/:id/cancel   body: { reason }
exports.cancelBooking = asyncHandler(async (req, res) => {
    const booking = await Booking.findById(req.params.id);
    if (!booking) throw new ApiError(404, "Booking not found.");
    if (!Booking.ACTIVE_STATUSES.includes(booking.status)) throw new ApiError(400, "Only active bookings can be cancelled.");
    const reason = String(req.body.reason || "").trim();
    if (reason.length < 5) throw new ApiError(400, "Please give a reason (it's shown to both sides).");
    booking.set({ status: "Cancelled", cancelledBy: "admin", cancelReason: reason.slice(0, 300), expiresAt: null });
    booking.log("Cancelled", "admin", reason);
    await booking.save();
    const msg = { type: "Booking", title: "Booking cancelled by AutoNexus", detail: `${booking.service} (${booking.mechanic}) was cancelled. Reason: ${reason}`, email: true };
    await notify(booking.user, { ...msg, link: "/bookings" });
    await notify(booking.mechanicUser, { ...msg, link: "/mechanic/schedule" });
    res.json({ message: "Booking cancelled. Both sides were notified.", booking });
});

/* ---------------- SOS monitor ---------------- */

// GET /api/admin/sos?status=active|all
exports.listSos = asyncHandler(async (req, res) => {
    const filter = req.query.status === "active" ? { status: { $in: SosEvent.ACTIVE } } : {};
    const events = await SosEvent.find(filter).sort({ createdAt: -1 }).limit(300);
    res.json({ events: events.map(e => ({ ...e.toJSON(), alerted: (e.notifiedGarages || []).length, declined: (e.declinedGarages || []).length, notifiedGarages: undefined, declinedGarages: undefined })) });
});

// POST /api/admin/sos/:id/resolve
exports.resolveSos = asyncHandler(async (req, res) => {
    const event = await SosEvent.findById(req.params.id);
    if (!event) throw new ApiError(404, "SOS not found.");
    if (!SosEvent.ACTIVE.includes(event.status)) throw new ApiError(400, "This SOS is already closed.");
    event.set({ status: "Resolved", resolvedAt: new Date(), resolvedBy: "admin" });
    await event.save();
    await notify(event.user, { type: "SOS", title: "Your SOS was closed by AutoNexus", detail: "If you still need help, raise a new SOS or call 112.", link: "/sos" });
    if (event.assignedMechanic) await notify(event.assignedMechanic, { type: "SOS", title: "SOS closed by admin", detail: `${event.customerName || "The customer"}'s SOS was closed.`, link: "/mechanic/sos" });
    res.json({ message: "SOS closed.", event });
});

/* ---------------- Reviews moderation ---------------- */

// GET /api/admin/reviews?filter=all|hidden|low&q=
exports.listReviews = asyncHandler(async (req, res) => {
    const filter = { status: "Completed", rating: { $ne: null } };
    if (req.query.filter === "hidden") filter["review.hidden"] = true;
    if (req.query.filter === "low") filter.rating = { $lte: 2 };
    if (req.query.q) {
        const re = new RegExp(escapeRegex(req.query.q), "i");
        filter.$or = [{ customerName: re }, { mechanic: re }, { "review.comment": re }];
    }
    const reviews = await Booking.find(filter).sort({ "review.createdAt": -1 }).limit(300);
    res.json({ reviews });
});

async function setHidden(req, res, hidden) {
    const booking = await Booking.findById(req.params.id);
    if (!booking || !booking.rating) throw new ApiError(404, "Review not found.");
    booking.review.hidden = hidden;
    booking.review.hiddenReason = hidden ? String(req.body.reason || "").trim().slice(0, 200) : "";
    await booking.save();
    if (booking.garage) await refreshGarageRating(booking.garage);
    res.json({ message: hidden ? "Review hidden. The garage's rating was recalculated." : "Review visible again.", booking });
}
exports.hideReview = asyncHandler((req, res) => setHidden(req, res, true));
exports.unhideReview = asyncHandler((req, res) => setHidden(req, res, false));

/* ---------------- Announcements ---------------- */

// POST /api/admin/announce   body: { audience: "all"|"customers"|"mechanics", title, message }
exports.announce = asyncHandler(async (req, res) => {
    const title = String(req.body.title || "").trim();
    const message = String(req.body.message || "").trim();
    if (title.length < 3 || message.length < 5) throw new ApiError(400, "Write a title and a message.");
    const roles = req.body.audience === "customers" ? ["customer"] : req.body.audience === "mechanics" ? ["mechanic"] : ["customer", "mechanic"];
    const users = await User.find({ role: { $in: roles }, status: "active" }).select("_id role");
    await Promise.all(users.map(u => notify(u._id, { type: "Announcement", title: title.slice(0, 100), detail: message.slice(0, 500), link: u.role === "mechanic" ? "/mechanic" : "/dashboard" })));
    res.json({ message: `Announcement sent to ${users.length} user${users.length === 1 ? "" : "s"}.`, sent: users.length });
});

/* ---------------- Contact messages (landing page form) ---------------- */

// GET /api/admin/messages?filter=unread|all|archived&q=
exports.listMessages = asyncHandler(async (req, res) => {
    const filter = {};
    if (req.query.filter === "archived") filter.archived = true;
    else {
        filter.archived = { $ne: true };
        if (req.query.filter === "unread") filter.read = false;
    }
    if (req.query.q) {
        const rx = new RegExp(escapeRegex(String(req.query.q).trim()), "i");
        filter.$or = [{ name: rx }, { email: rx }, { message: rx }, { vehicleModel: rx }];
    }
    const [messages, unread, total] = await Promise.all([
        ContactMessage.find(filter).sort({ createdAt: -1 }).limit(300),
        ContactMessage.countDocuments({ read: false, archived: { $ne: true } }),
        ContactMessage.countDocuments({ archived: { $ne: true } })
    ]);
    res.json({ messages, unread, total });
});

// PATCH /api/admin/messages/:id   body: { read?, archived?, replied? }
exports.updateMessage = asyncHandler(async (req, res) => {
    const msg = await ContactMessage.findById(req.params.id);
    if (!msg) throw new ApiError(404, "Message not found.");
    if (typeof req.body.read === "boolean") msg.read = req.body.read;
    if (typeof req.body.archived === "boolean") { msg.archived = req.body.archived; if (req.body.archived) msg.read = true; }
    if (req.body.replied === true) { msg.repliedAt = new Date(); msg.read = true; }
    await msg.save();
    res.json({ message: req.body.archived ? "Message archived." : req.body.archived === false ? "Moved back to the inbox." : "Message updated.", contact: msg });
});

// DELETE /api/admin/messages/:id
exports.deleteMessage = asyncHandler(async (req, res) => {
    const msg = await ContactMessage.findByIdAndDelete(req.params.id);
    if (!msg) throw new ApiError(404, "Message not found.");
    res.json({ message: "Message deleted." });
});
