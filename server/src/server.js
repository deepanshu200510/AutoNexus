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
    // Accounts created before email verification existed are treated as verified customers.
    await User.collection.updateMany({ emailVerified: { $exists: false } }, { $set: { emailVerified: true, role: "customer", hasPassword: true } });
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
        if (!env.googleClientId) console.log("[api] Google sign-in is off (set GOOGLE_CLIENT_ID in server/.env to enable it).");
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
