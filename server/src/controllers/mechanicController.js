/**
 * Customer side of garages: find real approved garages nearby, see details,
 * check free slots, favourites, and the OpenStreetMap geocoding proxy.
 */
const Garage = require("../models/Garage");
const Booking = require("../models/Booking");
const FavoriteMechanic = require("../models/FavoriteMechanic");
const { ApiError, asyncHandler } = require("../utils/http");
const schedule = require("../utils/schedule");
const { isDateString } = require("../utils/dates");

const CATEGORY_LABELS = {
    car_repair: "Car Repair", engine: "Engine", tyres: "Tyres", battery: "Battery", oil: "Oil / Service",
    ac: "AC", electrical: "Electrical", body: "Body / Paint", car_wash: "Car Wash", towing: "Towing", other: "Other"
};

function readCoords(query) {
    const lat = Number(query.lat);
    const lng = Number(query.lng);
    if (!Number.isFinite(lat) || !Number.isFinite(lng) || Math.abs(lat) > 90 || Math.abs(lng) > 180) {
        throw new ApiError(400, "Valid lat and lng are required.");
    }
    return { lat, lng };
}

function freeNow(garage, jobs) {
    const { date, minutes } = schedule.localNow();
    const busy = jobs.filter(b => {
        if (String(b.garage) !== String(garage._id)) return false;
        if (b.status === "InProgress") return true;
        if ((b.confirmedDate || b.date) !== date) return false;
        const start = schedule.toMinutes(b.confirmedTime || b.time);
        return start <= minutes && minutes < start + (b.durationMins || 60);
    }).length;
    return Math.max(0, garage.capacity - busy);
}

// What customers are allowed to see about a garage.
function publicGarage(garage, extra = {}) {
    const g = garage.toJSON();
    return {
        id: g.id,
        name: g.garageName,
        garageName: g.garageName,
        ownerName: g.ownerName,
        phone: g.phone,
        description: g.description,
        address: g.address,
        city: g.city,
        lat: g.lat,
        lng: g.lng,
        photos: g.photos.map(p => ({ id: p.id, url: `/api/garages/${g.id}/photos/${p.id}` })),
        services: g.services.filter(s => s.active).map(s => ({ ...s, categoryLabel: CATEGORY_LABELS[s.category] || s.category })),
        serviceTags: [...new Set(g.services.filter(s => s.active).map(s => CATEGORY_LABELS[s.category] || s.category))],
        workingHours: g.workingHours,
        capacity: g.capacity,
        acceptsSos: g.acceptsSos,
        rating: g.ratingCount ? g.ratingAvg : null,
        ratingCount: g.ratingCount,
        completedJobs: g.completedJobs,
        live: schedule.liveStatus(garage),
        ...extra
    };
}

// GET /api/garages/nearby?lat&lng&radiusKm=10&category=tyres&openNow=1
exports.nearby = asyncHandler(async (req, res) => {
    const { lat, lng } = readCoords(req.query);
    const radiusKm = Math.min(Math.max(Number(req.query.radiusKm) || 10, 1), 50);

    const garages = await Garage.find({
        approvalStatus: "approved",
        availability: { $ne: "permanently_closed" },
        ...schedule.boundingBox(lat, lng, radiusKm)
    });
    const jobs = await Booking.find({ garage: { $in: garages.map(g => g._id) }, status: { $in: schedule.ACTIVE_JOB_STATUSES } });
    const favIds = new Set((await FavoriteMechanic.find({ user: req.user._id })).map(f => f.mechanicId));

    let list = garages
        .map(g => publicGarage(g, {
            distance: Number(schedule.distanceKm(lat, lng, g.lat, g.lng).toFixed(2)),
            freeNow: freeNow(g, jobs),
            favorite: favIds.has(String(g._id))
        }))
        .filter(g => g.distance <= radiusKm);

    if (req.query.category && req.query.category !== "all") list = list.filter(g => g.services.some(s => s.category === req.query.category));
    if (req.query.openNow === "1") list = list.filter(g => g.live.open);
    list.sort((a, b) => a.distance - b.distance);

    res.json({ garages: list, radiusKm, categories: CATEGORY_LABELS });
});

async function approvedGarage(id) {
    const garage = await Garage.findOne({ _id: id, approvalStatus: "approved" });
    if (!garage) throw new ApiError(404, "This garage isn't available.");
    return garage;
}

// GET /api/garages/:id
exports.details = asyncHandler(async (req, res) => {
    const garage = await approvedGarage(req.params.id);
    const jobs = await Booking.find({ garage: garage._id, status: { $in: schedule.ACTIVE_JOB_STATUSES } });
    const reviews = await Booking.find({ garage: garage._id, status: "Completed", rating: { $ne: null } })
        .sort({ "review.createdAt": -1 }).limit(20);
    const fav = await FavoriteMechanic.exists({ user: req.user._id, mechanicId: String(garage._id) });
    res.json({
        garage: publicGarage(garage, { freeNow: freeNow(garage, jobs), favorite: Boolean(fav) }),
        reviews: reviews.map(r => ({
            id: r.id,
            name: (r.customerName || "Customer").split(" ")[0],
            rating: r.rating,
            comment: r.review.comment,
            service: r.service,
            date: r.review.createdAt || r.completedAt,
            reply: r.review.reply,
            repliedAt: r.review.repliedAt
        }))
    });
});

// GET /api/garages/:id/photos/:photoId
exports.photo = asyncHandler(async (req, res) => {
    const garage = await approvedGarage(req.params.id);
    const photo = garage.photos.id(req.params.photoId);
    if (!photo) throw new ApiError(404, "Photo not found.");
    const { sendStoredFile } = require("../utils/files");
    res.setHeader("Cache-Control", "private, max-age=3600");
    await sendStoredFile(res, photo);
});

// GET /api/garages/:id/availability?date=YYYY-MM-DD&serviceId=...
exports.availability = asyncHandler(async (req, res) => {
    const garage = await approvedGarage(req.params.id);
    const date = req.query.date;
    if (!isDateString(date)) throw new ApiError(400, "Choose a valid date.");
    const service = req.query.serviceId ? garage.services.id(req.query.serviceId) : null;
    const duration = service ? service.durationMins : 60;
    const jobs = await Booking.find({ garage: garage._id, status: { $in: schedule.ACTIVE_JOB_STATUSES } });
    const hours = schedule.hoursFor(garage, date);
    res.json({
        date,
        open: hours.open && !schedule.closedByOwner(garage, schedule.toDate(date, hours.end || "23:59")),
        hours,
        durationMins: duration,
        slots: schedule.daySlots(garage, jobs, date, duration)
    });
});

/* ---------------- Favourites ---------------- */

// GET /api/mechanics/favorites
exports.listFavorites = asyncHandler(async (req, res) => {
    const favorites = await FavoriteMechanic.find({ user: req.user._id }).sort({ createdAt: -1 });
    const garages = await Garage.find({ _id: { $in: favorites.map(f => f.mechanicId).filter(id => /^[a-f0-9]{24}$/.test(id)) } });
    const byId = new Map(garages.map(g => [String(g._id), g]));
    res.json({
        favorites: favorites.map(f => {
            const g = byId.get(f.mechanicId);
            return {
                ...f.toJSON(),
                name: g ? g.garageName : f.name,
                address: g ? g.address : f.address,
                services: g ? [...new Set(g.services.filter(s => s.active).map(s => CATEGORY_LABELS[s.category]))] : f.services,
                available: Boolean(g && g.approvalStatus === "approved" && g.availability !== "permanently_closed"),
                live: g ? schedule.liveStatus(g) : null
            };
        })
    });
});

// POST /api/mechanics/favorites   body: { mechanicId }  (garage id)
exports.addFavorite = asyncHandler(async (req, res) => {
    const garage = await approvedGarage(String(req.body.mechanicId || req.body.garage || ""));
    const favorite = await FavoriteMechanic.findOneAndUpdate(
        { user: req.user._id, mechanicId: String(garage._id) },
        { $set: { user: req.user._id, mechanicId: String(garage._id), name: garage.garageName, lat: garage.lat, lng: garage.lng, address: garage.address, phone: garage.phone, rating: garage.ratingAvg, services: garage.services.map(s => s.name) } },
        { upsert: true, new: true, runValidators: true, setDefaultsOnInsert: true }
    );
    res.status(201).json({ favorite });
});

// DELETE /api/mechanics/favorites/:mechanicId
exports.removeFavorite = asyncHandler(async (req, res) => {
    await FavoriteMechanic.deleteOne({ user: req.user._id, mechanicId: req.params.mechanicId });
    res.json({ message: "Removed from favourites." });
});

/* ---------------- OpenStreetMap geocoding (city search + map pin address) ---------------- */

const geocodeCache = new Map();
async function nominatim(path) {
    if (geocodeCache.has(path)) return geocodeCache.get(path);
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 8000);
    try {
        const response = await fetch(`https://nominatim.openstreetmap.org/${path}`, {
            headers: { Accept: "application/json", "User-Agent": "AutoNexus/2.0 (vehicle assistance app)" },
            signal: controller.signal
        });
        if (!response.ok) throw new Error(`Nominatim responded ${response.status}`);
        const data = await response.json();
        if (geocodeCache.size > 500) geocodeCache.clear();
        geocodeCache.set(path, data);
        return data;
    } catch {
        throw new ApiError(502, "Location search is unavailable right now. Try again in a moment.");
    } finally {
        clearTimeout(timer);
    }
}

// GET /api/geocode?q=Chandigarh
exports.geocode = asyncHandler(async (req, res) => {
    const q = String(req.query.q || "").trim();
    if (!q) throw new ApiError(400, "Enter a city or location to search.");
    if (q.length > 200) throw new ApiError(400, "Search text is too long.");
    const results = await nominatim(`search?format=jsonv2&limit=1&q=${encodeURIComponent(q)}`);
    if (!Array.isArray(results) || !results.length) throw new ApiError(404, "Location not found.");
    res.json({ lat: parseFloat(results[0].lat), lng: parseFloat(results[0].lon), name: results[0].display_name });
});

// GET /api/geocode/reverse?lat&lng  -> address for a map pin
exports.reverseGeocode = asyncHandler(async (req, res) => {
    const { lat, lng } = readCoords(req.query);
    const data = await nominatim(`reverse?format=jsonv2&lat=${lat.toFixed(6)}&lon=${lng.toFixed(6)}`);
    const a = data.address || {};
    res.json({
        address: data.display_name || "",
        city: a.city || a.town || a.village || a.suburb || a.county || a.state_district || ""
    });
});

exports.CATEGORY_LABELS = CATEGORY_LABELS;
