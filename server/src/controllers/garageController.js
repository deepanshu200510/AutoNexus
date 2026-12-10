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
const env = require("../config/env");

const PROFILE_FIELDS = ["garageName", "ownerName", "phone", "description", "address", "city", "lat", "lng",
    "offersWorkshop", "offersDoorstep", "serviceRadiusKm", "doorstepFee", "experienceYears", "vehicleTypes"];

const toBool = v => v === true || v === "true" || v === "1" || v === 1 || v === "on";

function cleanProfile(body) {
    const data = pick(body, PROFILE_FIELDS);
    ["lat", "lng", "serviceRadiusKm", "doorstepFee", "experienceYears"].forEach(key => {
        if (key in data) data[key] = data[key] === "" ? undefined : Number(data[key]);
    });
    ["offersWorkshop", "offersDoorstep"].forEach(key => key in data && (data[key] = toBool(data[key])));
    if ("vehicleTypes" in data) {
        let list = data.vehicleTypes;
        if (typeof list === "string") {
            try { list = JSON.parse(list); } catch { list = list.split(","); }
        }
        data.vehicleTypes = (Array.isArray(list) ? list : []).map(v => String(v).trim()).filter(v => ["car", "bike", "commercial"].includes(v));
        if (!data.vehicleTypes.length) throw new ApiError(400, "Choose at least one vehicle type you work on.");
    }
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

// Setting up (services, hours, status, holidays) works as soon as an application exists, so a
// mechanic can get everything ready while waiting for approval. Suspended accounts can't.
function requireGarage(req, res, next) {
    if (!req.garage) return next(new ApiError(403, "Submit your registration first.", { code: "NO_GARAGE" }));
    if (req.garage.approvalStatus === "suspended") return next(new ApiError(403, "Your account is suspended.", { code: "GARAGE_SUSPENDED" }));
    next();
}

// Taking bookings and SOS calls needs an APPROVED garage.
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
        if (!garage.offersWorkshop) garage.capacity = 1; // someone working alone takes one job at a time (they can change it)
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
        if (services && !["approved"].includes(garage.approvalStatus) && !garage.services.length) garage.services = services.map(cleanService);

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

// PATCH /api/mechanic/settings   body: { capacity?, acceptsSos?, offersWorkshop?, offersDoorstep?, serviceRadiusKm?, doorstepFee?, vehicleTypes?, experienceYears? }
exports.updateSettings = asyncHandler(async (req, res) => {
    const data = pick(req.body, ["capacity", "acceptsSos"]);
    if ("capacity" in data) data.capacity = Number(data.capacity);
    if ("acceptsSos" in data) data.acceptsSos = Boolean(data.acceptsSos);
    // Service area: workshop and/or doorstep, how far you travel, visit fee.
    const area = cleanProfile(pick(req.body, ["offersWorkshop", "offersDoorstep", "serviceRadiusKm", "doorstepFee", "vehicleTypes", "experienceYears"]));
    req.garage.set({ ...data, ...area });
    await req.garage.save();
    res.json({ message: "Settings saved.", garage: req.garage });
});

// PATCH /api/mechanic/availability   body: { availability, closedUntil?, closedReason? }
exports.updateAvailability = asyncHandler(async (req, res) => {
    const { availability, closedReason = "" } = req.body;
    if (!["open", "temporarily_closed", "permanently_closed"].includes(availability)) throw new ApiError(400, "Invalid status.");

    const garage = req.garage;
    let closedUntil = null;
    if (availability === "temporarily_closed" && !req.body.untilReopened) {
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
            const insideClosure = availability === "permanently_closed" || !closedUntil || at < closedUntil;
            if (!insideClosure) continue;
            affected += 1;
            if (b.status === "Accepted" && availability === "temporarily_closed") continue; // mechanic decides
            b.status = b.status === "Accepted" ? "Cancelled" : "Rejected";
            b.cancelledBy = "mechanic";
            b.rejectionReason = availability === "permanently_closed" ? "The garage has closed permanently." : "The garage is temporarily closed at that time.";
            b.cancelReason = b.rejectionReason;
            b.log(b.status, "mechanic", b.rejectionReason);
            await b.save();
            await notify(b.user, { type: "Booking", title: `${garage.garageName} can't take your booking`, detail: b.rejectionReason, link: "/bookings", email: true });
        }
    }

    res.json({
        message: availability === "open" ? "You're online and taking bookings." : availability === "permanently_closed" ? "Closed permanently." : closedUntil ? "Temporarily closed." : "You're offline. Customers can't book you until you go online.",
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
        .filter(b => ["Accepted", "OnTheWay", "InProgress"].includes(b.status) && (b.confirmedDate || b.date) === date)
        .sort((a, b) => (a.confirmedTime || a.time).localeCompare(b.confirmedTime || b.time));
    const busyNow = bookings.filter(b => {
        if (b.status === "InProgress" || b.status === "OnTheWay") return true;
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
            upcoming: bookings.filter(b => ["Accepted", "OnTheWay"].includes(b.status)).length,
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
        upcoming: ["Accepted", "OnTheWay", "InProgress"],
        active: ["Requested", "TimeProposed", "Accepted", "OnTheWay", "InProgress"],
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
        link: "/bookings",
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
        detail: `Can you come on ${when(date, time)} instead? Accept or decline in My Bookings.`,
        link: "/bookings",
        email: true
    });
    res.json({ message: "New time sent to the customer.", booking });
});

// POST /api/mechanic/bookings/:id/onway   (doorstep jobs: tell the customer you're coming)
exports.onTheWay = asyncHandler(async (req, res) => {
    const booking = await findGarageBooking(req);
    if (booking.serviceMode !== "doorstep") throw new ApiError(400, "Only doorstep jobs have an \"on the way\" step.");
    if (booking.status !== "Accepted") throw new ApiError(400, "Only accepted bookings can be marked on the way.");
    booking.set({ status: "OnTheWay", onTheWayAt: new Date() });
    booking.log("OnTheWay", "mechanic", "Mechanic is on the way");
    await booking.save();
    await notify(booking.user, { type: "Booking", title: `${req.garage.garageName} is on the way 🚗`, detail: `Your mechanic is heading to ${booking.serviceLocation ? booking.serviceLocation.address : "your location"}. Keep your phone handy.`, link: "/bookings", email: true });
    res.json({ message: "Customer told you're on the way.", booking });
});

// POST /api/mechanic/bookings/:id/start
exports.start = asyncHandler(async (req, res) => {
    const booking = await findGarageBooking(req);
    if (!["Accepted", "OnTheWay"].includes(booking.status)) throw new ApiError(400, "Only accepted bookings can be started.");
    booking.set({ status: "InProgress", startedAt: new Date() });
    booking.log("InProgress", "mechanic", "Work started");
    await booking.save();
    await notify(booking.user, { type: "Booking", title: "Work has started", detail: `${req.garage.garageName} started on your ${booking.service}.`, link: "/bookings" });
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
        detail: `${req.garage.garageName} finished your ${booking.service}. Final bill: ₹${amount.toLocaleString("en-IN")}. Rate your experience in My Bookings.`,
        link: "/bookings",
        email: true
    });
    res.json({ message: "Job completed.", booking });
});

// POST /api/mechanic/bookings/:id/cancel   body: { reason }
exports.cancel = asyncHandler(async (req, res) => {
    const booking = await findGarageBooking(req);
    if (!["Accepted", "TimeProposed", "OnTheWay"].includes(booking.status)) throw new ApiError(400, "This booking can't be cancelled now.");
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
    const bookings = await Booking.find({ garage: req.garage._id, status: { $in: ["Accepted", "OnTheWay", "InProgress", "Completed"] } }).sort({ createdAt: -1 });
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
    await notify(booking.user, { type: "Review", title: `${req.garage.garageName} replied to your review`, detail: reply.slice(0, 140), link: "/bookings" });
    res.json({ message: "Reply posted.", booking });
});

/* ---------------- Holidays ---------------- */

// PUT /api/mechanic/holidays   body: { holidays: [{ date, reason }] }
exports.updateHolidays = asyncHandler(async (req, res) => {
    const list = Array.isArray(req.body.holidays) ? req.body.holidays : null;
    if (!list) throw new ApiError(400, "Send a list of days off.");
    const today = schedule.localNow().date;
    const clean = [];
    const seen = new Set();
    for (const h of list) {
        const date = String(h.date || "");
        if (!isDateString(date)) throw new ApiError(400, "Each day off needs a valid date.");
        if (date < today || seen.has(date)) continue; // past days and duplicates are dropped
        seen.add(date);
        clean.push({ date, reason: String(h.reason || "").trim().slice(0, 80) });
    }
    if (clean.length > 60) throw new ApiError(400, "You can plan up to 60 days off at a time.");
    req.garage.holidays = clean.sort((a, b) => a.date.localeCompare(b.date));
    await req.garage.save();

    // Pending requests on a day off are declined automatically (accepted jobs are left to the mechanic).
    const pending = await Booking.find({ garage: req.garage._id, status: { $in: ["Requested", "TimeProposed"] }, date: { $in: [...seen] } });
    for (const b of pending) {
        b.set({ status: "Rejected", rejectionReason: "The mechanic is off on that day.", expiresAt: null });
        b.log("Rejected", "mechanic", "Day off");
        await b.save();
        await notify(b.user, { type: "Booking", title: `${req.garage.garageName} is off on that day`, detail: "Your request was declined automatically. Try another date.", link: "/mechanics", email: true });
    }
    const clashes = await Booking.countDocuments({ garage: req.garage._id, status: { $in: ["Accepted", "OnTheWay"] }, confirmedDate: { $in: [...seen] } });
    res.json({ message: "Days off saved.", garage: req.garage, declined: pending.length, acceptedOnDaysOff: clashes });
});

/* ---------------- Busy hours (block a few hours) ---------------- */

// PUT /api/mechanic/blocked   body: { blocks: [{ date, start, end, reason }] }
exports.updateBlocked = asyncHandler(async (req, res) => {
    const list = Array.isArray(req.body.blocks) ? req.body.blocks : null;
    if (!list) throw new ApiError(400, "Send a list of busy times.");
    const now = schedule.localNow();
    const clean = [];
    for (const b of list) {
        const date = String(b.date || "");
        const start = String(b.start || "");
        const end = String(b.end || "");
        if (!isDateString(date) || !isTimeString(start) || !isTimeString(end)) throw new ApiError(400, "Each busy time needs a date, a start and an end time.");
        if (schedule.toMinutes(end) <= schedule.toMinutes(start)) throw new ApiError(400, "The end time must be after the start time.");
        if (date < now.date || (date === now.date && schedule.toMinutes(end) <= now.minutes)) continue; // already over
        const overlaps = clean.some(c => c.date === date && schedule.toMinutes(start) < schedule.toMinutes(c.end) && schedule.toMinutes(end) > schedule.toMinutes(c.start));
        if (overlaps) throw new ApiError(400, `Two busy times overlap on ${date}. Merge them into one.`);
        clean.push({ date, start, end, reason: String(b.reason || "").trim().slice(0, 80) });
    }
    if (clean.length > 100) throw new ApiError(400, "You can plan up to 100 busy times at a time.");
    req.garage.blockedSlots = clean.sort((a, b) => (a.date + a.start).localeCompare(b.date + b.start));
    await req.garage.save();

    // New requests that fall inside a busy time are declined automatically; accepted jobs are only reported.
    const pending = await Booking.find({ garage: req.garage._id, status: "Requested", date: { $in: clean.map(c => c.date) } });
    let declined = 0;
    for (const bk of pending) {
        const start = schedule.toMinutes(bk.time);
        const flex = bk.timeMode === "flexible" ? bk.flexMinutes : 0;
        // Only decline if no start time in the customer's window is still free of the block.
        const free = [];
        for (let m = start - flex; m <= start + flex; m += 15) if (!schedule.blockedAt(req.garage, bk.date, m, bk.durationMins)) free.push(m);
        if (free.length) continue;
        bk.set({ status: "Rejected", rejectionReason: "The mechanic is busy at that time.", expiresAt: null });
        bk.log("Rejected", "mechanic", "Busy at that time");
        await bk.save();
        declined += 1;
        await notify(bk.user, { type: "Booking", title: `${req.garage.garageName} is busy then`, detail: "Your request was declined automatically. Try another time.", link: "/mechanics", email: true });
    }
    const jobs = await Booking.find({ garage: req.garage._id, status: { $in: schedule.ACTIVE_JOB_STATUSES }, confirmedDate: { $in: clean.map(c => c.date) } });
    const clashes = jobs.filter(j => schedule.blockedAt(req.garage, j.confirmedDate, schedule.toMinutes(j.confirmedTime), j.durationMins)).length;
    res.json({ message: "Busy times saved.", garage: req.garage, declined, acceptedClashes: clashes });
});

/* ---------------- Calendar ---------------- */

// GET /api/mechanic/calendar?month=YYYY-MM  - every booking that month + days off + busy times
exports.calendar = asyncHandler(async (req, res) => {
    const month = /^\d{4}-\d{2}$/.test(String(req.query.month || "")) ? req.query.month : schedule.localNow().date.slice(0, 7);
    const from = `${month}-01`;
    const to = `${month}-31`;
    const bookings = await Booking.find({
        garage: req.garage._id,
        status: { $nin: ["Expired"] },
        $or: [{ confirmedDate: { $gte: from, $lte: to } }, { confirmedDate: "", date: { $gte: from, $lte: to } }]
    }).sort({ confirmedTime: 1, time: 1 });
    res.json({
        month,
        bookings,
        holidays: (req.garage.holidays || []).filter(h => h.date >= from && h.date <= to),
        blocked: (req.garage.blockedSlots || []).filter(b => b.date >= from && b.date <= to),
        workingHours: req.garage.workingHours
    });
});

/* ---------------- Customer detail ---------------- */

// GET /api/mechanic/customers/:id  - one customer's history with you (only customers you've served or accepted)
exports.customerDetail = asyncHandler(async (req, res) => {
    const bookings = await Booking.find({ garage: req.garage._id, user: req.params.id }).sort({ createdAt: -1 });
    const served = bookings.some(b => ["Accepted", "OnTheWay", "InProgress", "Completed"].includes(b.status));
    if (!served) throw new ApiError(404, "Customer not found.");
    const user = await User.findById(req.params.id).select("name phone location avatar createdAt");
    const done = bookings.filter(b => b.status === "Completed");
    const vehicles = new Map();
    bookings.forEach(b => {
        if (!b.vehicleName) return;
        const v = vehicles.get(b.vehicleName) || { name: b.vehicleName, visits: 0, lastVisit: null };
        if (b.status === "Completed") {
            v.visits += 1;
            if (!v.lastVisit || b.completedAt > v.lastVisit) v.lastVisit = b.completedAt;
        }
        vehicles.set(b.vehicleName, v);
    });
    const latest = bookings[0];
    const rated = done.filter(b => b.rating);
    res.json({
        customer: {
            id: req.params.id,
            name: (user && user.name) || latest.customerName || "Customer",
            phone: latest.customerPhone || (user && user.phone) || "",
            city: (user && user.location) || "",
            avatar: (user && user.avatar) || "",
            memberSince: user ? user.createdAt : null
        },
        stats: {
            bookings: bookings.length,
            completed: done.length,
            spent: done.reduce((sum, b) => sum + (b.amount || 0), 0),
            cancelled: bookings.filter(b => b.status === "Cancelled").length,
            avgRating: rated.length ? Number((rated.reduce((s, b) => s + b.rating, 0) / rated.length).toFixed(1)) : null,
            firstVisit: done.length ? done[done.length - 1].completedAt : null,
            lastVisit: done.length ? done[0].completedAt : null
        },
        vehicles: [...vehicles.values()],
        bookings
    });
});

/* ---------------- Earnings ---------------- */

// GET /api/mechanic/earnings?days=30
exports.earnings = asyncHandler(async (req, res) => {
    const days = Math.min(Math.max(Number(req.query.days) || 30, 7), 365);
    const { date: today } = schedule.localNow();
    const since = new Date(schedule.toDate(today, "00:00").getTime() - (days - 1) * 86400000);
    const done = await Booking.find({ garage: req.garage._id, status: "Completed", completedAt: { $gte: since } }).sort({ completedAt: 1 });
    const localDay = d => new Date(d.getTime() + env.businessUtcOffsetMinutes * 60000).toISOString().slice(0, 10);

    const series = [];
    for (let i = 0; i < days; i++) {
        const day = new Date(since.getTime() + i * 86400000 + env.businessUtcOffsetMinutes * 60000).toISOString().slice(0, 10);
        series.push({ date: day, amount: 0, jobs: 0 });
    }
    const byDay = new Map(series.map(r => [r.date, r]));
    const byService = new Map();
    let doorstep = 0;
    done.forEach(b => {
        const row = byDay.get(localDay(b.completedAt));
        if (row) { row.amount += b.amount || 0; row.jobs += 1; }
        const svc = byService.get(b.service) || { service: b.service, amount: 0, jobs: 0 };
        svc.amount += b.amount || 0; svc.jobs += 1;
        byService.set(b.service, svc);
        if (b.serviceMode === "doorstep") doorstep += 1;
    });
    const total = done.reduce((sum, b) => sum + (b.amount || 0), 0);
    res.json({
        days,
        total,
        jobs: done.length,
        average: done.length ? Math.round(total / done.length) : 0,
        doorstepJobs: doorstep,
        series,
        byService: [...byService.values()].sort((a, b) => b.amount - a.amount),
        recent: done.slice(-10).reverse().map(b => ({ id: b.id, date: b.completedAt, customer: b.customerName, service: b.service, amount: b.amount, mode: b.serviceMode }))
    });
});

exports.loadGarage = loadGarage;
exports.requireGarage = requireGarage;
exports.requireApproved = requireApproved;
exports.refreshGarageRating = refreshGarageRating;
