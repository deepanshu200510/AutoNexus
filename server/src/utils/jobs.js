/**
 * Background housekeeping that runs every minute while the server is up:
 *  - expire booking requests nobody answered in time
 */
const { expireStaleBookings } = require("./bookingFlow");

async function runOnce() {
    try {
        await expireStaleBookings();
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
