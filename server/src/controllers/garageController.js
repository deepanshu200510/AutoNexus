/**
 * Mechanic side: garage application, profile, services, hours, capacity,
 * open/closed status, dashboard, booking requests, customers and reviews.
 * Every route here is behind requireRole("mechanic").
 */
const Garage = require("../models/Garage");
const Booking = require("../models/Booking");
const User = require("../models/User");
const { removeFile, uploadedFiles, relativePath, storedPath } = require("../middleware/upload");
const { ApiError, asyncHandler, pick } = require("../utils/http");
const { sendStoredFile } = require("../utils/files");
const { notify } = require("../utils/notify");
const { expireStaleBookings, refreshGarageRating, when } = require("../utils/bookingFlow");
const schedule = require("../utils/schedule");
const { isDateString, isTimeString } = require("../utils/dates");

const PROFILE_FIELDS = ["garageName", "ownerName", "phone", "description", "address", "city", "lat", "lng"];

function cleanProfile(body) {
    const data = pick(body, PROFILE_FIELDS);
    ["lat", "lng"].forEach(key => {
        if (key in data) data[key] = data[key] === "" ? undefined : Number(data[key]);
    });
    Object.keys(data).forEach(key => typeof data[key] === "string" && (data[key] = data[key].trim()));
    return data;
}

function filesToDocs(files, kind) {
    return files.map(f => ({ kind, fileName: f.originalname, fileType: f.mimetype, size: f.size, storagePath: relativePath(f) }));
}

function parseServices(raw) {
    if (!raw) return null;
    try {
        const list = typeof raw === "string" ? JSON.parse(raw) : raw;
        return Array.isArray(list) ? list : null;
    } catch {
        throw new ApiError(400, "Services list is not valid.");
    }
}

function cleanService(s) {
    const svc = pick(s, ["name", "category", "priceMin", "priceMax", "durationMins", "active"]);
    ["priceMin", "priceMax", "durationMins"].forEach(k => k in svc && (svc[k] = Number(svc[k]) || 0));
    if (svc.priceMax && svc.priceMin && svc.priceMax < svc.priceMin) throw new ApiError(400, `"${svc.name}": max price can't be below min price.`);
    return svc;
}

// Loads the logged-in mechanic's garage (if any) onto req.garage.
const loadGarage = asyncHandler(async (req, res, next) => {
    req.garage = await Garage.findOne({ user: req.user._id });
    next();
});

// Running-the-garage routes need an APPROVED garage.
function requireApproved(req, res, next) {
    if (!req.garage) return next(new ApiError(403, "Submit your garage application first.", { code: "NO_GARAGE" }));
    if (req.garage.approvalStatus !== "approved") {
        return next(new ApiError(403, "Your garage isn't approved yet.", { code: `GARAGE_${req.garage.approvalStatus.toUpperCase()}` }));
    }
    next();
}

/* ---------------- Application ---------------- */

// GET /api/mechanic/garage
exports.getGarage = asyncHandler(async (req, res) => {
    res.json({ garage: req.garage || null });
});

// POST /api/mechanic/garage   (multipart: fields + photos[] + documents[])
exports.apply = asyncHandler(async (req, res) => {
    const files = uploadedFiles(req);
    try {
        if (req.garage) throw new ApiError(409, "You've already submitted an application. Edit it instead.");
        const photos = (req.files && req.files.photos) || [];
        const documents = (req.files && req.files.documents) || [];
        if (!documents.length) throw new ApiError(400, "Please upload at least one proof document (shop licence, GST, Aadhaar or similar).");

        const services = (parseServices(req.body.services) || []).map(cleanService);
        const garage = new Garage({
            ...cleanProfile(req.body),
            user: req.user._id,
            services,
            photos: filesToDocs(photos, "photo"),
            documents: filesToDocs(documents, "document"),
            approvalStatus: "pending",
            submittedAt: new Date()
        });
        await garage.save();
        if (!req.user.phone && garage.phone) {
            req.user.phone = garage.phone;
            await req.user.save();
        }
        await notifyAdmins("New garage application", `${garage.garageName} (${garage.city || garage.address}) is waiting for review.`);
        res.status(201).json({ message: "Application submitted. We'll email you once it's reviewed.", garage });
    } catch (err) {
        await Promise.all(files.map(f => removeFile(f.path)));
        throw err;
    }
});

// PUT /api/mechanic/garage   (multipart; edit profile, add files; resubmits a rejected application)
exports.updateGarage = asyncHandler(async (req, res) => {
    const files = uploadedFiles(req);
    try {
        const garage = req.garage;
        if (!garage) throw new ApiError(404, "No application found.");
        if (garage.approvalStatus === "suspended") throw new ApiError(403, "Your garage is suspended. Contact support.");

        garage.set(cleanProfile(req.body));
        const services = parseServices(req.body.services);
        if (services && garage.approvalStatus !== "approved") garage.services = services.map(cleanService);

        const photos = (req.files && req.files.photos) || [];
        const documents = (req.files && req.files.documents) || [];
        if (garage.photos.length + photos.length > 6) throw new ApiError(400, "You can have at most 6 photos.");
        if (garage.documents.length + documents.length > 5) throw new ApiError(400, "You can have at most 5 documents.");
        garage.photos.push(...filesToDocs(photos, "photo"));
        garage.documents.push(...filesToDocs(documents, "document"));

        let resubmitted = false;
        if (garage.approvalStatus === "rejected" || req.body.resubmit === "true") {
            if (garage.approvalStatus === "rejected") {
                if (!garage.documents.length) throw new ApiError(400, "Please upload at least one proof document.");
                garage.approvalStatus = "pending";
                garage.rejectionReason = "";
                garage.submittedAt = new Date();
                resubmitted = true;
            }
        }
        await garage.save();
        if (resubmitted) await notifyAdmins("Garage application resubmitted", `${garage.garageName} updated and resubmitted their application.`);
        res.json({ message: resubmitted ? "Application resubmitted for review." : "Garage profile saved.", garage });
    } catch (err) {
        await Promise.all(files.map(f => removeFile(f.path)));
        throw err;
    }
});

// DELETE /api/mechanic/garage/files/:fileId
exports.removeGarageFile = asyncHandler(async (req, res) => {
    const garage = req.garage;
    if (!garage) throw new ApiError(404, "No garage found.");
    const file = garage.photos.id(req.params.fileId) || garage.documents.id(req.params.fileId);
    if (!file) throw new ApiError(404, "File not found.");
    if (file.kind === "document" && garage.documents.length <= 1 && garage.approvalStatus !== "approved") {
        throw new ApiError(400, "Keep at least one proof document on your application.");
    }
    const full = storedPath(file.storagePath);
    file.deleteOne();
    await garage.save();
    await removeFile(full);
    res.json({ message: "File removed.", garage });
});

// GET /api/mechanic/garage/files/:fileId
exports.garageFile = asyncHandler(async (req, res) => {
    const garage = req.garage;
    const file = garage && (garage.photos.id(req.params.fileId) || garage.documents.id(req.params.fileId));
    if (!file) throw new ApiError(404, "File not found.");
    await sendStoredFile(res, file, Boolean(req.query.download));
});

async function notifyAdmins(title, detail) {
    const admins = await User.find({ role: "admin", status: "active" }).select("_id");
    await Promise.all(admins.map(a => notify(a._id, { type: "Admin", title, detail, link: "/admin/applications" })));
}

/* ---------------- Services, hours, capacity, status ---------------- */

// POST /api/mechanic/services
exports.addService = asyncHandler(async (req, res) => {
    req.garage.services.push(cleanService(req.body));
    await req.garage.save();
    res.status(201).json({ garage: req.garage });
});

// PUT /api/mechanic/services/:serviceId
exports.updateService = asyncHandler(async (req, res) => {
    const service = req.garage.services.id(req.params.serviceId);
    if (!service) throw new ApiError(404, "Service not found.");
    service.set(cleanService(req.body));
    await req.garage.save();
    res.json({ garage: req.garage });
});

// DELETE /api/mechanic/services/:serviceId
exports.removeService = asyncHandler(async (req, res) => {
    const service = req.garage.services.id(req.params.serviceId);
    if (!service) throw new ApiError(404, "Service not found.");
    service.deleteOne();
    await req.garage.save();
    res.json({ garage: req.garage });
});

// PUT /api/mechanic/hours   body: { workingHours: [{ day, open, start, end, breakStart, breakEnd }] }
exports.updateHours = asyncHandler(async (req, res) => {
    const hours = Array.isArray(req.body.workingHours) ? req.body.workingHours : null;
    if (!hours || hours.length !== 7) throw new ApiError(400, "Send hours for all 7 days.");
    const clean = hours.map(h => {
        const row = pick(h, ["day", "open", "start", "end", "breakStart", "breakEnd"]);
        row.day = Number(row.day);
        row.open = Boolean(row.open);
        if (row.open) {
            if (!isTimeString(row.start) || !isTimeString(row.end) || row.end <= row.start) {
                throw new ApiError(400, `${schedule.DAY_NAMES[row.day]}: closing time must be after opening time.`);
            }
            if (row.breakStart || row.breakEnd) {
                if (!isTimeString(row.breakStart) || !isTimeString(row.breakEnd) || row.breakEnd <= row.breakStart
                    || row.breakStart < row.start || row.breakEnd > row.end) {
                    throw new ApiError(400, `${schedule.DAY_NAMES[row.day]}: break must be inside working hours.`);
                }
            }
        }
        return row;
    });
    if (new Set(clean.map(h => h.day)).size !== 7) throw new ApiError(400, "Each day must appear once.");
    req.garage.workingHours = clean.sort((a, b) => a.day - b.day);
    await req.garage.save();
    res.json({ message: "Working hours saved.", garage: req.garage });
});

// PATCH /api/mechanic/settings   body: { capacity?, acceptsSos? }
exports.updateSettings = asyncHandler(async (req, res) => {
    const data = pick(req.body, ["capacity", "acceptsSos"]);
    if ("capacity" in data) data.capacity = Number(data.capacity);
    if ("acceptsSos" in data) data.acceptsSos = Boolean(data.acceptsSos);
    req.garage.set(data);
    await req.garage.save();
    res.json({ message: "Settings saved.", garage: req.garage });
});

// PATCH /api/mechanic/availability   body: { availability, closedUntil?, closedReason? }
exports.updateAvailability = asyncHandler(async (req, res) => {
    const { availability, closedReason = "" } = req.body;
    if (!["open", "temporarily_closed", "permanently_closed"].includes(availability)) throw new ApiError(400, "Invalid status.");

    const garage = req.garage;
    let closedUntil = null;
    if (availability === "temporarily_closed") {
        closedUntil = req.body.closedUntil ? new Date(req.body.closedUntil) : null;
        if (!closedUntil || Number.isNaN(closedUntil.getTime()) || closedUntil <= new Date()) {
            throw new ApiError(400, "Choose when you'll reopen (a future date and time).");
        }
    }
    garage.set({ availability, closedUntil, closedReason: availability === "open" ? "" : String(closedReason).slice(0, 200) });
    await garage.save();

    // Pending requests that fall in the closed period are declined automatically.
    let affected = 0;
    if (availability !== "open") {
        const active = await Booking.find({ garage: garage._id, status: { $in: ["Requested", "TimeProposed", "Accepted"] } });
        for (const b of active) {
            const at = schedule.toDate(b.confirmedDate || b.date, b.confirmedTime || b.time);
            const insideClosure = availability === "permanently_closed" || at < closedUntil;
            if (!insideClosure) continue;
            affected += 1;
            if (b.status === "Accepted" && availability === "temporarily_closed") continue; // mechanic decides
            b.status = b.status === "Accepted" ? "Cancelled" : "Rejected";
            b.cancelledBy = "mechanic";
            b.rejectionReason = availability === "permanently_closed" ? "The garage has closed permanently." : "The garage is temporarily closed at that time.";
            b.cancelReason = b.rejectionReason;
            b.log(b.status, "mechanic", b.rejectionReason);
            await b.save();
            await notify(b.user, { type: "Booking", title: `${garage.garageName} can't take your booking`, detail: b.rejectionReason, link: "/profile", email: true });
        }
    }

    res.json({
        message: availability === "open" ? "Garage is open." : availability === "permanently_closed" ? "Garage closed permanently." : "Garage temporarily closed.",
        affected,
        garage
    });
});

/* ---------------- Dashboard ---------------- */

function startOf(unit) {
    const { date } = schedule.localNow();
    const d = schedule.toDate(date, "00:00");
    if (unit === "week") {
        const day = schedule.localNow().day; // 0 = Sunday
        return new Date(d.getTime() - ((day + 6) % 7) * 86400000); // Monday
    }
    if (unit === "month") return schedule.toDate(`${date.slice(0, 7)}-01`, "00:00");
    return d;
}

// GET /api/mechanic/dashboard
exports.dashboard = asyncHandler(async (req, res) => {
    await expireStaleBookings();
    const garage = req.garage;
    const bookings = await Booking.find({ garage: garage._id }).sort({ createdAt: -1 });
    const { date, minutes } = schedule.localNow();

    const requests = bookings.filter(b => ["Requested"].includes(b.status));
    const today = bookings
        .filter(b => ["Accepted", "InProgress"].includes(b.status) && (b.confirmedDate || b.date) === date)
        .sort((a, b) => (a.confirmedTime || a.time).localeCompare(b.confirmedTime || b.time));
    const busyNow = bookings.filter(b => {
        if (b.status === "InProgress") return true;
        if (b.status !== "Accepted" || (b.confirmedDate || b.date) !== date) return false;
        const start = schedule.toMinutes(b.confirmedTime || b.time);
        return start <= minutes && minutes < start + (b.durationMins || 60);
    }).length;

    const completed = bookings.filter(b => b.status === "Completed");
    const sum = since => completed.filter(b => b.completedAt && b.completedAt >= since).reduce((s, b) => s + (b.amount || 0), 0);

    res.json({
        garage,
        live: schedule.liveStatus(garage),
        stats: {
            newRequests: requests.length,
            todayJobs: today.length,
            inProgress: bookings.filter(b => b.status === "InProgress").length,
            upcoming: bookings.filter(b => b.status === "Accepted").length,
            busyNow,
            capacity: garage.capacity,
            earnings: { today: sum(startOf("day")), week: sum(startOf("week")), month: sum(startOf("month")), total: completed.reduce((s, b) => s + (b.amount || 0), 0) },
            rating: garage.ratingAvg,
            ratingCount: garage.ratingCount,
            completedJobs: completed.length
        },
        requests: requests.slice(0, 5),
        today
    });
});

/* ---------------- Booking requests ---------------- */

// GET /api/mechanic/bookings?scope=requests|upcoming|history|all
exports.listBookings = asyncHandler(async (req, res) => {
    await expireStaleBookings();
    const scopes = {
        requests: ["Requested", "TimeProposed"],
        upcoming: ["Accepted", "InProgress"],
        history: ["Completed", "Rejected", "Expired", "Cancelled"]
    };
    const filter = { garage: req.garage._id };
    if (scopes[req.query.scope]) filter.status = { $in: scopes[req.query.scope] };
    const bookings = await Booking.find(filter).sort(req.query.scope === "upcoming" ? { confirmedDate: 1, confirmedTime: 1 } : { createdAt: -1 });
    res.json({ bookings });
});

async function findGarageBooking(req) {
    const booking = await Booking.findOne({ _id: req.params.id, garage: req.garage._id });
    if (!booking) throw new ApiError(404, "Booking not found.");
    return booking;
}

async function garageJobs(garageId) {
    return Booking.find({ garage: garageId, status: { $in: schedule.ACTIVE_JOB_STATUSES } });
}

// POST /api/mechanic/bookings/:id/accept   body: { time? }  (time must be inside the customer's window)
exports.accept = asyncHandler(async (req, res) => {
    await expireStaleBookings();
    const booking = await findGarageBooking(req);
    if (booking.status !== "Requested") throw new ApiError(400, `This booking is ${booking.status.toLowerCase()} and can't be accepted.`);

    const time = req.body.time || booking.time;
    if (!isTimeString(time)) throw new ApiError(400, "Choose a valid time.");
    if (!schedule.inWindow(booking.time, booking.timeMode, booking.flexMinutes, time)) {
        throw new ApiError(400, booking.timeMode === "strict"
            ? "The customer asked for this exact time. Propose a new time instead."
            : `Pick a time within ±${booking.flexMinutes} minutes of ${booking.time}, or propose a new time.`);
    }
    const slot = schedule.checkSlot(req.garage, await garageJobs(req.garage._id), booking.date, time, booking.durationMins);
    if (!slot.ok) throw new ApiError(409, slot.reason);

    booking.set({ status: "Accepted", confirmedDate: booking.date, confirmedTime: time, expiresAt: null });
    booking.log("Accepted", "mechanic", `Confirmed for ${when(booking.date, time)}`);
    await booking.save();
    await notify(booking.user, {
        type: "Booking",
        title: `${req.garage.garageName} accepted your booking`,
        detail: `${booking.service} confirmed for ${when(booking.date, time)}.`,
        link: "/profile",
        email: true
    });
    res.json({ message: "Booking accepted.", booking });
});

// POST /api/mechanic/bookings/:id/reject   body: { reason }
exports.reject = asyncHandler(async (req, res) => {
    const booking = await findGarageBooking(req);
    if (!["Requested", "TimeProposed"].includes(booking.status)) throw new ApiError(400, "Only pending requests can be rejected.");
    const reason = String(req.body.reason || "").trim();
    if (!reason) throw new ApiError(400, "Please give the customer a reason.");
    booking.set({ status: "Rejected", rejectionReason: reason.slice(0, 300), expiresAt: null });
    booking.log("Rejected", "mechanic", reason);
    await booking.save();
    await notify(booking.user, { type: "Booking", title: `${req.garage.garageName} couldn't take your booking`, detail: reason, link: "/mechanics", email: true });
    res.json({ message: "Request rejected.", booking });
});

// POST /api/mechanic/bookings/:id/propose   body: { date, time, note? }
exports.propose = asyncHandler(async (req, res) => {
    await expireStaleBookings();
    const booking = await findGarageBooking(req);
    if (booking.status !== "Requested") throw new ApiError(400, "You can only propose a time for a new request.");
    const { date, time, note = "" } = req.body;
    if (!isDateString(date) || !isTimeString(time)) throw new ApiError(400, "Choose a valid date and time.");
    const slot = schedule.checkSlot(req.garage, await garageJobs(req.garage._id), date, time, booking.durationMins);
    if (!slot.ok) throw new ApiError(409, slot.reason);

    booking.set({ status: "TimeProposed", proposedDate: date, proposedTime: time, proposalNote: String(note).slice(0, 300), expiresAt: null });
    booking.log("TimeProposed", "mechanic", `Proposed ${when(date, time)}${note ? ` – ${note}` : ""}`);
    await booking.save();
    await notify(booking.user, {
        type: "Booking",
        title: `${req.garage.garageName} suggested another time`,
        detail: `Can you come on ${when(date, time)} instead? Accept or decline in My Profile.`,
        link: "/profile",
        email: true
    });
    res.json({ message: "New time sent to the customer.", booking });
});

// POST /api/mechanic/bookings/:id/start
exports.start = asyncHandler(async (req, res) => {
    const booking = await findGarageBooking(req);
    if (booking.status !== "Accepted") throw new ApiError(400, "Only accepted bookings can be started.");
    booking.set({ status: "InProgress", startedAt: new Date() });
    booking.log("InProgress", "mechanic", "Work started");
    await booking.save();
    await notify(booking.user, { type: "Booking", title: "Work has started", detail: `${req.garage.garageName} started on your ${booking.service}.`, link: "/profile" });
    res.json({ message: "Job started.", booking });
});

// POST /api/mechanic/bookings/:id/complete   body: { amount, notes? }
exports.complete = asyncHandler(async (req, res) => {
    const booking = await findGarageBooking(req);
    if (booking.status !== "InProgress") throw new ApiError(400, "Start the job before completing it.");
    const amount = Number(req.body.amount);
    if (!Number.isFinite(amount) || amount < 0) throw new ApiError(400, "Enter the final bill amount.");
    booking.set({ status: "Completed", amount, finalNotes: String(req.body.notes || "").slice(0, 1000), completedAt: new Date() });
    booking.log("Completed", "mechanic", `Final bill ₹${amount.toLocaleString("en-IN")}`);
    await booking.save();
    await Garage.updateOne({ _id: req.garage._id }, { $inc: { completedJobs: 1 } });
    await notify(booking.user, {
        type: "Booking",
        title: "Your service is complete ✅",
        detail: `${req.garage.garageName} finished your ${booking.service}. Final bill: ₹${amount.toLocaleString("en-IN")}. Rate your experience in My Profile.`,
        link: "/profile",
        email: true
    });
    res.json({ message: "Job completed.", booking });
});

// POST /api/mechanic/bookings/:id/cancel   body: { reason }
exports.cancel = asyncHandler(async (req, res) => {
    const booking = await findGarageBooking(req);
    if (!["Accepted", "TimeProposed"].includes(booking.status)) throw new ApiError(400, "This booking can't be cancelled now.");
    const reason = String(req.body.reason || "").trim();
    if (!reason) throw new ApiError(400, "Please tell the customer why.");
    booking.set({ status: "Cancelled", cancelledBy: "mechanic", cancelReason: reason.slice(0, 300) });
    booking.log("Cancelled", "mechanic", reason);
    await booking.save();
    await notify(booking.user, { type: "Booking", title: `${req.garage.garageName} cancelled your booking`, detail: reason, link: "/mechanics", email: true });
    res.json({ message: "Booking cancelled.", booking });
});

/* ---------------- Customers & reviews ---------------- */

// GET /api/mechanic/customers
exports.customers = asyncHandler(async (req, res) => {
    const bookings = await Booking.find({ garage: req.garage._id, status: { $in: ["Accepted", "InProgress", "Completed"] } }).sort({ createdAt: -1 });
    const map = new Map();
    bookings.forEach(b => {
        const key = String(b.user);
        const row = map.get(key) || { id: key, name: b.customerName || "Customer", phone: b.customerPhone || "", vehicles: new Set(), visits: 0, spent: 0, lastVisit: null };
        row.vehicles.add(b.vehicleName);
        if (b.status === "Completed") {
            row.visits += 1;
            row.spent += b.amount || 0;
            const visit = b.completedAt || b.updatedAt;
            if (!row.lastVisit || visit > row.lastVisit) row.lastVisit = visit;
        }
        map.set(key, row);
    });
    res.json({ customers: [...map.values()].map(r => ({ ...r, vehicles: [...r.vehicles].filter(Boolean) })) });
});

// GET /api/mechanic/reviews
exports.reviews = asyncHandler(async (req, res) => {
    const reviews = await Booking.find({ garage: req.garage._id, status: "Completed", rating: { $ne: null } }).sort({ "review.createdAt": -1 });
    res.json({ reviews, ratingAvg: req.garage.ratingAvg, ratingCount: req.garage.ratingCount });
});

// POST /api/mechanic/reviews/:id/reply   body: { reply }
exports.replyReview = asyncHandler(async (req, res) => {
    const booking = await findGarageBooking(req);
    if (!booking.rating) throw new ApiError(400, "There's no review to reply to.");
    const reply = String(req.body.reply || "").trim();
    if (!reply) throw new ApiError(400, "Write a reply first.");
    booking.review.reply = reply.slice(0, 1000);
    booking.review.repliedAt = new Date();
    await booking.save();
    await notify(booking.user, { type: "Review", title: `${req.garage.garageName} replied to your review`, detail: reply.slice(0, 140), link: "/profile" });
    res.json({ message: "Reply posted.", booking });
});

exports.loadGarage = loadGarage;
exports.requireApproved = requireApproved;
exports.refreshGarageRating = refreshGarageRating;
