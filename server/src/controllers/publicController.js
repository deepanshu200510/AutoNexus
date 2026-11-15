const Garage = require("../models/Garage");
const Booking = require("../models/Booking");
const User = require("../models/User");
const { asyncHandler } = require("../utils/http");

// GET /api/public/stats - real numbers for the landing page
exports.stats = asyncHandler(async (req, res) => {
    const [garages, cityList, completed, customers, top] = await Promise.all([
        Garage.countDocuments({ approvalStatus: "approved" }),
        Garage.distinct("city", { approvalStatus: "approved" }),
        Booking.countDocuments({ status: "Completed" }),
        User.countDocuments({ role: "customer", emailVerified: true }),
        Garage.find({ approvalStatus: "approved", availability: { $ne: "permanently_closed" } }).sort({ ratingAvg: -1, ratingCount: -1 }).limit(3)
    ]);
    res.json({
        garages,
        cities: cityList.filter(Boolean).length,
        completedBookings: completed,
        customers,
        topGarages: top.map(g => ({ id: g.id, name: g.garageName, city: g.city, rating: g.ratingCount ? g.ratingAvg : null, ratingCount: g.ratingCount }))
    });
});
