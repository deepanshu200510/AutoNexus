/**
 * Background housekeeping that runs every minute while the server is up:
 *  - expire booking requests nobody answered in time
 *  - remove unverified sign-ups older than 24 h and expired one-time codes
 *    (MongoDB's TTL indexes do this too; this is a safety net)
 */
const User = require("../models/User");
const AuthToken = require("../models/AuthToken");
const { expireStaleBookings } = require("./bookingFlow");

async function runOnce() {
    try {
        await expireStaleBookings();
        const now = new Date();
        await User.deleteMany({ emailVerified: false, unverifiedExpiresAt: { $ne: null, $lte: now } });
        await AuthToken.deleteMany({ expiresAt: { $lte: now } });
    } catch (err) {
        console.error("[jobs]", err.message);
    }
}

function startJobs() {
    runOnce();
    const timer = setInterval(runOnce, 60 * 1000);
    timer.unref();
    return timer;
}

module.exports = { startJobs, runOnce };
