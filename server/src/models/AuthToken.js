const mongoose = require("mongoose");
const crypto = require("crypto");

/**
 * One-time secrets: email verification codes (OTP) and password reset links.
 * Only a SHA-256 hash is stored, never the code itself, and MongoDB deletes
 * each document automatically when it expires (TTL index).
 */
const authTokenSchema = new mongoose.Schema(
    {
        user: { type: mongoose.Schema.Types.ObjectId, ref: "User", required: true, index: true },
        purpose: { type: String, enum: ["verify-email", "change-email", "reset-password"], required: true },
        hash: { type: String, required: true },
        attempts: { type: Number, default: 0 },
        // Extra data, e.g. the new address for an email change.
        meta: { type: mongoose.Schema.Types.Mixed, default: null },
        expiresAt: { type: Date, required: true }
    },
    { timestamps: true }
);

authTokenSchema.index({ expiresAt: 1 }, { expireAfterSeconds: 0 });

authTokenSchema.statics.hash = value => crypto.createHash("sha256").update(String(value)).digest("hex");

module.exports = mongoose.model("AuthToken", authTokenSchema);
