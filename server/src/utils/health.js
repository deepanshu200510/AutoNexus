/**
 * Vehicle health score.
 *
 * This is the same formula the original app ran in the browser
 * (autonexus-sync.js). It now lives on the server so every page - and the
 * AI assistant - read one single, consistent number from the API.
 *
 * Health falls slowly early in a component's life and faster as it nears its
 * expected service/replacement interval.
 */
const { daysSince } = require("./dates");

const HEALTH_INTERVALS = {
    engineDays: 365,
    engineKm: 12000,
    tyreDays: 365 * 3,
    brakeDays: 365 * 2,
    batteryDays: 365 * 5
};

// Score used for a part we have no date for (we can't know, so assume "okay").
const UNKNOWN_HEALTH = 70;

function smoothHealth(ratio) {
    if (!Number.isFinite(ratio)) return UNKNOWN_HEALTH;
    const r = Math.max(0, ratio);
    if (r <= 1) return Math.round(100 - 40 * Math.pow(r, 2));
    const extra = Math.min(2, r - 1);
    return Math.max(5, Math.round(60 - 40 * Math.pow(extra / 2, 1.25)));
}

function hasNumber(value) {
    return value !== undefined && value !== null && value !== "" && Number.isFinite(Number(value));
}

function computeVehicleHealth(vehicle, tzOffsetMinutes) {
    if (!vehicle) return { engine: 0, tyre: 0, brake: 0, battery: 0, overall: 0 };

    const serviceDays = daysSince(vehicle.lastServiceDate, tzOffsetMinutes);
    const kmSince = hasNumber(vehicle.lastServiceMileage) && hasNumber(vehicle.mileage)
        ? Math.max(0, Number(vehicle.mileage) - Number(vehicle.lastServiceMileage))
        : null;

    const dayRatio = serviceDays === null ? 0 : serviceDays / HEALTH_INTERVALS.engineDays;
    const kmRatio = kmSince === null ? 0 : kmSince / HEALTH_INTERVALS.engineKm;
    const engine = serviceDays === null && kmSince === null
        ? UNKNOWN_HEALTH
        : smoothHealth(Math.max(dayRatio, kmRatio));

    const partScore = (date, interval) => {
        const days = daysSince(date, tzOffsetMinutes);
        return days === null ? UNKNOWN_HEALTH : smoothHealth(days / interval);
    };

    const tyre = partScore(vehicle.tyresChangedDate, HEALTH_INTERVALS.tyreDays);
    const brake = partScore(vehicle.brakesChangedDate, HEALTH_INTERVALS.brakeDays);
    const battery = partScore(vehicle.batteryChangedDate, HEALTH_INTERVALS.batteryDays);
    const overall = Math.round(engine * 0.35 + tyre * 0.25 + brake * 0.2 + battery * 0.2);

    return { engine, tyre, brake, battery, overall };
}

function healthLabel(score) {
    if (score >= 75) return "Healthy";
    if (score >= 50) return "Needs Attention";
    return "Service Soon";
}

module.exports = { HEALTH_INTERVALS, computeVehicleHealth, healthLabel };
