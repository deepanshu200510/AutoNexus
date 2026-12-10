const path = require("path");

require("dotenv").config({ path: path.join(__dirname, "..", "..", ".env") });

const env = {
    nodeEnv: process.env.NODE_ENV || "development",
    port: Number(process.env.PORT) || 5000,
    mongoUri: process.env.MONGODB_URI || "mongodb://127.0.0.1:27017/autonexus",
    jwtSecret: process.env.JWT_SECRET || "",
    jwtExpiresIn: process.env.JWT_EXPIRES_IN || "7d",
    clientOrigins: (process.env.CLIENT_ORIGIN || "http://localhost:5173")
        .split(",")
        .map(origin => origin.trim())
        .filter(Boolean),
    // Public address of the React app, used in links inside emails.
    clientUrl: (process.env.CLIENT_URL || process.env.CLIENT_ORIGIN || "http://localhost:5173").split(",")[0].trim().replace(/\/$/, ""),
    uploadDir: path.resolve(__dirname, "..", "..", process.env.UPLOAD_DIR || "uploads"),
    maxFileBytes: (Number(process.env.MAX_FILE_MB) || 10) * 1024 * 1024,
    maxStorageBytes: (Number(process.env.MAX_STORAGE_MB) || 100) * 1024 * 1024,

    // Google sign-in (OAuth Client ID from Google Cloud Console)
    googleClientId: process.env.GOOGLE_CLIENT_ID || "",
    googleTokenInfoUrl: process.env.GOOGLE_TOKENINFO_URL || "https://oauth2.googleapis.com/tokeninfo",

    // Email (Gmail + App Password). If not set, emails are printed in the server console.
    gmailUser: process.env.GMAIL_USER || "",
    gmailAppPassword: (process.env.GMAIL_APP_PASSWORD || "").replace(/\s+/g, ""),
    mailFrom: process.env.MAIL_FROM || "",

    // Skip the DNS (MX) lookup for email domains - only for offline development/tests.
    skipEmailDnsCheck: process.env.SKIP_EMAIL_DNS_CHECK === "true",

    // Booking rules
    requestTimeoutMinutes: Number(process.env.REQUEST_TIMEOUT_MINUTES) || 15,
    sosRadiusKm: Number(process.env.SOS_RADIUS_KM) || 15,
    // Garages work in Indian Standard Time unless configured otherwise.
    businessUtcOffsetMinutes: Number.isFinite(Number(process.env.BUSINESS_UTC_OFFSET_MINUTES))
        ? Number(process.env.BUSINESS_UTC_OFFSET_MINUTES)
        : 330
};

if (!env.jwtSecret) {
    if (env.nodeEnv === "production") {
        throw new Error("JWT_SECRET must be set in production. Add it to server/.env");
    }
    env.jwtSecret = "autonexus-dev-secret-change-me";
    console.warn("[env] JWT_SECRET is not set - using an insecure development secret.");
}

module.exports = env;
