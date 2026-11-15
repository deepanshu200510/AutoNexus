/**
 * Shared location helper.
 *
 * The last known position is cached (24 h) so moving between pages doesn't
 * make the browser ask for location permission again and again. Explicit
 * buttons ("Use my location", "Locate me", SOS) pass `force: true` to get a
 * fresh GPS reading.
 */
const CACHE_KEY = "autonexus_last_location";
const DEFAULT_MAX_AGE_MS = 24 * 60 * 60 * 1000;

function readCache() {
    try {
        const raw = localStorage.getItem(CACHE_KEY);
        return raw ? JSON.parse(raw) : null;
    } catch {
        return null;
    }
}

function writeCache(position) {
    try {
        localStorage.setItem(CACHE_KEY, JSON.stringify({
            lat: position.coords.latitude,
            lng: position.coords.longitude,
            accuracy: position.coords.accuracy,
            ts: Date.now()
        }));
    } catch {
        /* storage unavailable - ignore */
    }
}

export function getUserLocation({
    force = false,
    maxAgeMs = DEFAULT_MAX_AGE_MS,
    geoOptions = { enableHighAccuracy: true, timeout: 12000, maximumAge: 60000 }
} = {}) {
    if (!force) {
        const cached = readCache();
        if (cached && Date.now() - cached.ts < maxAgeMs) {
            return Promise.resolve({ lat: cached.lat, lng: cached.lng, accuracy: cached.accuracy, cached: true });
        }
    }

    return new Promise((resolve, reject) => {
        if (!navigator.geolocation) {
            reject(new Error("Geolocation is not supported by this browser."));
            return;
        }
        navigator.geolocation.getCurrentPosition(
            position => {
                writeCache(position);
                resolve({
                    lat: position.coords.latitude,
                    lng: position.coords.longitude,
                    accuracy: position.coords.accuracy,
                    cached: false
                });
            },
            error => reject(error),
            geoOptions
        );
    });
}

export const INDIA_CENTER = [20.5937, 78.9629];
