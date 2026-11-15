const fs = require("fs");
const env = require("./config/env");
const connectDB = require("./config/db");
const app = require("./app");
const { startJobs } = require("./utils/jobs");
const Booking = require("./models/Booking");
const SosEvent = require("./models/SosEvent");
const User = require("./models/User");

// Data written by v2.0 used older status names; bring it up to date once.
async function migrate() {
    await Booking.collection.updateMany({ status: "Confirmed" }, { $set: { status: "Accepted" } });
    await Booking.collection.updateMany({ status: "Pending" }, { $set: { status: "Requested" } });
    await SosEvent.collection.updateMany({ status: "Active" }, { $set: { status: "Searching" } });
    // v2 bookings were made with demo garages that no longer exist (no "garage" field), so they can
    // never be accepted or completed. Close any that are still open so they don't block new bookings.
    await Booking.collection.updateMany(
        { garage: { $in: [null] }, status: { $in: ["Requested", "TimeProposed", "Accepted", "OnTheWay", "InProgress"] } },
        { $set: { status: "Cancelled", cancelledBy: "system", cancelReason: "Booked with a demo garage in the old version of AutoNexus." } }
    );
    // Old SOS requests had no garage dispatch, so close any still open.
    await SosEvent.collection.updateMany(
        { assignedGarage: { $in: [null] }, notifiedGarages: { $exists: false }, status: { $in: ["Searching", "Assigned"] } },
        { $set: { status: "Resolved", resolvedBy: "system", resolvedAt: new Date() } }
    );
    // Accounts created before email verification existed are treated as verified customers.
    await User.collection.updateMany({ emailVerified: { $exists: false } }, { $set: { emailVerified: true, role: "customer", hasPassword: true } });
    // Email codes were removed: any sign-up still waiting for a code becomes a normal account,
    // and the old "delete unverified accounts after 24 h" index is dropped so nobody gets deleted.
    await User.collection.updateMany({ emailVerified: false }, { $set: { emailVerified: true }, $unset: { unverifiedExpiresAt: "" } });
    await User.collection.dropIndex("unverifiedExpiresAt_1").catch(() => {});
    await User.db.collection("authtokens").drop().catch(() => {});
}

async function start() {
    fs.mkdirSync(env.uploadDir, { recursive: true });

    try {
        await connectDB();
    } catch (err) {
        console.error(`[db] Could not connect to MongoDB at ${env.mongoUri}`);
        console.error(`[db] ${err.message}`);
        console.error("[db] Is MongoDB running? Check MONGODB_URI in server/.env");
        process.exit(1);
    }

    await migrate().catch(err => console.error("[migrate]", err.message));
    startJobs();

    const server = app.listen(env.port, () => {
        console.log(`[api] AutoNexus API running on http://localhost:${env.port}`);
    });

    const shutdown = signal => {
        console.log(`[api] ${signal} received, shutting down...`);
        server.close(() => process.exit(0));
        setTimeout(() => process.exit(1), 10000).unref();
    };
    process.on("SIGINT", () => shutdown("SIGINT"));
    process.on("SIGTERM", () => shutdown("SIGTERM"));
}

start();
