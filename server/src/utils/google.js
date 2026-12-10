/**
 * Verifies a Google Sign-In ID token using Google's official tokeninfo
 * endpoint (no extra package needed). Returns the trusted profile.
 */
const env = require("../config/env");
const { ApiError } = require("./http");

async function verifyGoogleCredential(credential) {
    if (!env.googleClientId) throw new ApiError(503, "Google sign-in isn't configured on the server yet (GOOGLE_CLIENT_ID).");
    if (!credential || typeof credential !== "string") throw new ApiError(400, "Missing Google credential.");

    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 8000);
    let info;
    try {
        const res = await fetch(`${env.googleTokenInfoUrl}?id_token=${encodeURIComponent(credential)}`, { signal: controller.signal });
        info = await res.json();
        if (!res.ok) throw new ApiError(401, "Google sign-in failed. Please try again.");
    } catch (err) {
        if (err instanceof ApiError) throw err;
        throw new ApiError(502, "Couldn't reach Google to verify your sign-in. Try again in a moment.");
    } finally {
        clearTimeout(timer);
    }

    // The token must be issued FOR our app, by Google, and not expired.
    const issuerOk = info.iss === "accounts.google.com" || info.iss === "https://accounts.google.com";
    const audienceOk = info.aud === env.googleClientId;
    const notExpired = Number(info.exp) * 1000 > Date.now();
    if (!issuerOk || !audienceOk || !notExpired) throw new ApiError(401, "Invalid Google sign-in. Please try again.");
    if (!(info.email_verified === true || info.email_verified === "true")) {
        throw new ApiError(401, "Your Google email isn't verified.");
    }

    return {
        googleId: info.sub,
        email: String(info.email).toLowerCase(),
        name: info.name || info.given_name || String(info.email).split("@")[0],
        picture: info.picture || ""
    };
}

module.exports = { verifyGoogleCredential };
