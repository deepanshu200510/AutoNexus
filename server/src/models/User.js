const mongoose = require("mongoose");
const bcrypt = require("bcryptjs");
const toJSON = require("./plugins/toJSON");
const { optionalDate } = require("../utils/dates");

const ROLES = ["customer", "mechanic", "admin"];

const userSchema = new mongoose.Schema(
    {
        role: { type: String, enum: ROLES, default: "customer", index: true },
        name: { type: String, required: [true, "Name is required"], trim: true, maxlength: 80 },
        email: {
            type: String,
            required: [true, "Email is required"],
            unique: true,
            lowercase: true,
            trim: true,
            match: [/^[^\s@]+@[^\s@]+\.[^\s@]+$/, "Invalid email address"]
        },

        // Profile details. Not required at the database level because Google
        // sign-ups don't provide them; `profileComplete` tells the app to ask.
        phone: {
            type: String,
            trim: true,
            default: "",
            validate: { validator: v => !v || /^\+?[0-9\s-]{7,20}$/.test(v), message: "Invalid phone number" }
        },
        location: { type: String, trim: true, maxlength: 120, default: "" },
        gender: { type: String, enum: ["", "Male", "Female", "Other", "Prefer not to say"], default: "" },
        dob: { type: String, default: "", validate: optionalDate },
        avatar: { type: String, default: "" },

        // Sign-in methods. A user can have a password, Google, or both (linked by email).
        passwordHash: { type: String, select: false, private: true },
        hasPassword: { type: Boolean, default: false },
        googleId: { type: String, index: { unique: true, sparse: true }, private: true },

        // Email verification (6-digit code). Unverified sign-ups are deleted
        // automatically by MongoDB after 24 hours (TTL index below).
        emailVerified: { type: Boolean, default: false },
        unverifiedExpiresAt: { type: Date, default: null, private: true },

        // Admins can block an account.
        status: { type: String, enum: ["active", "blocked"], default: "active" },
        blockedReason: { type: String, default: "" },

        // Bumped on password reset so every old login token stops working.
        tokenVersion: { type: Number, default: 0, private: true },

        settings: {
            theme: { type: String, enum: ["dark", "light"], default: "dark" },
            notifications: { type: Boolean, default: true },
            emailUpdates: { type: Boolean, default: true }
        }
    },
    { timestamps: true }
);

// TTL: MongoDB removes the document once `unverifiedExpiresAt` has passed.
// Verified users have it set to null, so they are never touched.
userSchema.index({ unverifiedExpiresAt: 1 }, { expireAfterSeconds: 0 });

userSchema.virtual("city").get(function getCity() {
    return this.location;
});

userSchema.virtual("hasGoogle").get(function hasGoogle() {
    return Boolean(this.googleId);
});

// Customers need these details to use the app (mechanics fill a garage application instead).
userSchema.virtual("profileComplete").get(function profileComplete() {
    if (this.role === "customer") return Boolean(this.phone && this.location && this.gender && this.dob);
    if (this.role === "mechanic") return Boolean(this.phone);
    return true;
});

userSchema.methods.setPassword = async function setPassword(password) {
    this.passwordHash = await bcrypt.hash(password, 12);
    this.hasPassword = true;
};

userSchema.methods.checkPassword = function checkPassword(password) {
    if (!this.passwordHash) return Promise.resolve(false);
    return bcrypt.compare(password, this.passwordHash);
};

// 8+ characters with at least one letter and one number. Symbols allowed.
userSchema.statics.isStrongPassword = function isStrongPassword(password) {
    return typeof password === "string" && password.length >= 8 && password.length <= 128
        && /[A-Za-z]/.test(password) && /\d/.test(password);
};

userSchema.plugin(toJSON);
userSchema.statics.ROLES = ROLES;

module.exports = mongoose.model("User", userSchema);
