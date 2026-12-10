const crypto = require("crypto");
const User = require("../models/User");
const AuthToken = require("../models/AuthToken");
const env = require("../config/env");
const { signToken } = require("../middleware/auth");
const { ApiError, asyncHandler, pick } = require("../utils/http");
const { isDateString, todayString } = require("../utils/dates");
const { checkEmail } = require("../utils/emailCheck");
const { verifyGoogleCredential } = require("../utils/google");
const { sendMail, templates, mailEnabled } = require("../utils/mailer");

const OTP_TTL_MS = 10 * 60 * 1000;
const OTP_MAX_ATTEMPTS = 5;
const RESEND_COOLDOWN_MS = 60 * 1000;
const RESET_TTL_MS = 15 * 60 * 1000;
const UNVERIFIED_TTL_MS = 24 * 60 * 60 * 1000;

const PROFILE_FIELDS = ["name", "phone", "location", "gender", "dob"];

function cleanProfile(body) {
    const data = pick(body, PROFILE_FIELDS);
    Object.keys(data).forEach(key => {
        if (typeof data[key] === "string") data[key] = data[key].trim();
    });
    if (!data.location && typeof body.city === "string") data.location = body.city.trim();
    return data;
}

function checkDob(dob) {
    if (dob === undefined || dob === "") return;
    if (!isDateString(dob)) throw new ApiError(400, "Date of birth must be a valid date.");
    if (dob > todayString()) throw new ApiError(400, "Date of birth can't be in the future.");
}

function authResponse(user, extra = {}) {
    return { token: signToken(user), user, ...extra };
}

/* ---------------- One-time codes ---------------- */

async function issueOtp(user, { purpose = "verify-email", email = user.email, meta = null } = {}) {
    const last = await AuthToken.findOne({ user: user._id, purpose }).sort({ createdAt: -1 });
    if (last && Date.now() - last.createdAt.getTime() < RESEND_COOLDOWN_MS) {
        const wait = Math.ceil((RESEND_COOLDOWN_MS - (Date.now() - last.createdAt.getTime())) / 1000);
        throw new ApiError(429, `Please wait ${wait}s before requesting another code.`, { retryAfter: wait });
    }

    const code = String(crypto.randomInt(0, 1000000)).padStart(6, "0");
    await AuthToken.deleteMany({ user: user._id, purpose });
    await AuthToken.create({ user: user._id, purpose, hash: AuthToken.hash(code), meta, expiresAt: new Date(Date.now() + OTP_TTL_MS) });

    const mail = templates.verifyEmail(user.name, code);
    try {
        await sendMail({ to: email, ...mail });
    } catch {
        throw new ApiError(502, "We couldn't send the verification email right now. Please try again shortly.");
    }
}

// Checks a code; throws a helpful error if wrong. Returns the token document.
async function consumeOtp(user, purpose, code) {
    const token = await AuthToken.findOne({ user: user._id, purpose, expiresAt: { $gt: new Date() } }).sort({ createdAt: -1 });
    if (!token) throw new ApiError(400, "This code has expired. Request a new one.", { code: "OTP_EXPIRED" });
    if (token.attempts >= OTP_MAX_ATTEMPTS) throw new ApiError(429, "Too many wrong attempts. Request a new code.", { code: "OTP_LOCKED" });

    if (AuthToken.hash(String(code || "").trim()) !== token.hash) {
        token.attempts += 1;
        await token.save();
        const left = OTP_MAX_ATTEMPTS - token.attempts;
        throw new ApiError(400, left > 0 ? `Incorrect code. ${left} attempt${left === 1 ? "" : "s"} left.` : "Too many wrong attempts. Request a new code.", { code: left > 0 ? "OTP_WRONG" : "OTP_LOCKED" });
    }
    await AuthToken.deleteMany({ user: user._id, purpose });
    return token;
}

/* ---------------- Public endpoints ---------------- */

// GET /api/auth/config - what the sign-in screens can offer
exports.config = (req, res) => {
    res.json({ googleClientId: env.googleClientId || null, emailDelivery: mailEnabled ? "gmail" : "console" });
};

// POST /api/auth/check-email - live "is this email real?" check while typing
exports.checkEmail = asyncHandler(async (req, res) => {
    const result = await checkEmail(req.body.email);
    if (!result.ok) return res.json({ ok: false, reason: result.reason });
    const taken = await User.exists({ email: result.email, emailVerified: true });
    res.json(taken ? { ok: false, reason: "This email is already registered. Try signing in.", taken: true } : { ok: true });
});

// POST /api/auth/signup  body: { role: "customer"|"mechanic", name, email, password, confirmPassword, phone, location, gender, dob }
exports.signup = asyncHandler(async (req, res) => {
    const role = req.body.role === "mechanic" ? "mechanic" : "customer";
    const data = cleanProfile(req.body);
    const { password, confirmPassword } = req.body;

    const required = role === "customer" ? PROFILE_FIELDS : ["name", "phone"];
    if (required.some(key => !data[key]) || !req.body.email) throw new ApiError(400, "Please complete all required fields.");

    const emailCheck = await checkEmail(req.body.email);
    if (!emailCheck.ok) throw new ApiError(400, emailCheck.reason, { field: "email" });
    const email = emailCheck.email;

    if (!User.isStrongPassword(password)) throw new ApiError(400, "Password must be at least 8 characters and include a letter and a number.");
    if (confirmPassword !== undefined && password !== confirmPassword) throw new ApiError(400, "Passwords do not match.");
    checkDob(data.dob);

    let user = await User.findOne({ email }).select("+passwordHash");
    if (user && user.emailVerified) throw new ApiError(409, "Email already registered. Try signing in.");

    // An earlier sign-up that was never verified can simply be redone.
    if (!user) user = new User({ email });
    user.set({ ...data, role, emailVerified: false, unverifiedExpiresAt: new Date(Date.now() + UNVERIFIED_TTL_MS) });
    await user.setPassword(password);
    await user.save();

    await AuthToken.deleteMany({ user: user._id, purpose: "verify-email" });
    await issueOtp(user);
    res.status(201).json({ message: "We've sent a 6-digit code to your email.", needsVerification: true, email });
});

// POST /api/auth/verify-email  body: { email, code }  -> logs the user in
exports.verifyEmail = asyncHandler(async (req, res) => {
    const email = String(req.body.email || "").trim().toLowerCase();
    const user = await User.findOne({ email });
    if (!user) throw new ApiError(400, "This code has expired. Please sign up again.", { code: "OTP_EXPIRED" });
    if (user.emailVerified) throw new ApiError(400, "This email is already verified. Please sign in.", { code: "ALREADY_VERIFIED" });

    await consumeOtp(user, "verify-email", req.body.code);
    user.emailVerified = true;
    user.unverifiedExpiresAt = null;
    await user.save();
    res.json({ message: "Email verified.", ...authResponse(user) });
});

// POST /api/auth/resend-code  body: { email }
exports.resendCode = asyncHandler(async (req, res) => {
    const email = String(req.body.email || "").trim().toLowerCase();
    const user = await User.findOne({ email, emailVerified: false });
    if (user) await issueOtp(user);
    res.json({ message: "If that sign-up is waiting for verification, a new code is on its way." });
});

// POST /api/auth/login
exports.login = asyncHandler(async (req, res) => {
    const email = String(req.body.email || "").trim().toLowerCase();
    const password = String(req.body.password || "");
    if (!email || !password) throw new ApiError(400, "Please enter your email and password.");

    const user = await User.findOne({ email }).select("+passwordHash +tokenVersion");
    if (user && !user.passwordHash && user.googleId) {
        throw new ApiError(400, "This account uses Google sign-in. Click \"Continue with Google\", or use \"Forgot password?\" to set a password.", { code: "GOOGLE_ACCOUNT" });
    }
    if (!user || !(await user.checkPassword(password))) throw new ApiError(401, "Invalid email or password.");
    if (user.status === "blocked") throw new ApiError(403, `This account has been blocked${user.blockedReason ? `: ${user.blockedReason}` : "."}`, { code: "BLOCKED" });

    if (!user.emailVerified) {
        try { await issueOtp(user); } catch { /* cooldown - the earlier code is still valid */ }
        throw new ApiError(403, "Please verify your email. We've sent you a code.", { code: "EMAIL_NOT_VERIFIED", email });
    }

    res.json({ message: "Login successful.", ...authResponse(user) });
});

// POST /api/auth/google  body: { credential, role? }
exports.google = asyncHandler(async (req, res) => {
    const profile = await verifyGoogleCredential(req.body.credential);
    const wantedRole = req.body.role === "mechanic" ? "mechanic" : "customer";

    let user = await User.findOne({ googleId: profile.googleId }).select("+tokenVersion");
    let isNew = false;

    if (!user) {
        user = await User.findOne({ email: profile.email }).select("+passwordHash +tokenVersion");
        if (user) {
            // Same email -> link Google to the existing account (no duplicates).
            if (!user.emailVerified) {
                // An unverified sign-up could have been made by someone else
                // using this address; Google proves ownership, so drop that password.
                user.passwordHash = undefined;
                user.hasPassword = false;
            }
            user.googleId = profile.googleId;
            user.emailVerified = true;
            user.unverifiedExpiresAt = null;
            if (!user.avatar) user.avatar = profile.picture;
            await user.save();
        } else {
            user = await User.create({
                role: wantedRole,
                name: profile.name,
                email: profile.email,
                googleId: profile.googleId,
                avatar: profile.picture,
                emailVerified: true
            });
            isNew = true;
        }
    }

    if (user.status === "blocked") throw new ApiError(403, `This account has been blocked${user.blockedReason ? `: ${user.blockedReason}` : "."}`, { code: "BLOCKED" });
    res.json({ message: "Signed in with Google.", ...authResponse(user, { isNew }) });
});

// POST /api/auth/forgot-password  body: { email }
exports.forgotPassword = asyncHandler(async (req, res) => {
    const email = String(req.body.email || "").trim().toLowerCase();
    // Same answer either way, so nobody can use this to find out who has an account.
    const reply = { message: "If an account exists for that email, we've sent a password reset link." };
    if (!email) throw new ApiError(400, "Please enter your email.");

    const user = await User.findOne({ email });
    if (!user || user.status === "blocked") return res.json(reply);

    const recent = await AuthToken.findOne({ user: user._id, purpose: "reset-password" }).sort({ createdAt: -1 });
    if (recent && Date.now() - recent.createdAt.getTime() < RESEND_COOLDOWN_MS) return res.json(reply);

    const raw = crypto.randomBytes(32).toString("hex");
    await AuthToken.deleteMany({ user: user._id, purpose: "reset-password" });
    await AuthToken.create({ user: user._id, purpose: "reset-password", hash: AuthToken.hash(raw), expiresAt: new Date(Date.now() + RESET_TTL_MS) });

    const url = `${env.clientUrl}/reset-password?token=${raw}`;
    try {
        await sendMail({ to: user.email, ...templates.resetPassword(user.name, url) });
    } catch {
        throw new ApiError(502, "We couldn't send the email right now. Please try again shortly.");
    }
    res.json(reply);
});

// POST /api/auth/reset-password  body: { token, password, confirmPassword }
exports.resetPassword = asyncHandler(async (req, res) => {
    const { token, password, confirmPassword } = req.body;
    const record = token ? await AuthToken.findOne({ purpose: "reset-password", hash: AuthToken.hash(token), expiresAt: { $gt: new Date() } }) : null;
    if (!record) throw new ApiError(400, "This reset link is invalid or has expired. Request a new one.", { code: "RESET_INVALID" });

    if (!User.isStrongPassword(password)) throw new ApiError(400, "Password must be at least 8 characters and include a letter and a number.");
    if (confirmPassword !== undefined && password !== confirmPassword) throw new ApiError(400, "Passwords do not match.");

    const user = await User.findById(record.user).select("+passwordHash +tokenVersion");
    if (!user) throw new ApiError(400, "This reset link is invalid or has expired.", { code: "RESET_INVALID" });

    await user.setPassword(password);
    user.tokenVersion = (user.tokenVersion || 0) + 1; // signs out every device
    user.emailVerified = true; // they proved they own the inbox
    user.unverifiedExpiresAt = null;
    await user.save();
    await AuthToken.deleteMany({ user: user._id, purpose: "reset-password" });

    res.json({ message: "Password updated. You can sign in with your new password now." });
});

/* ---------------- Signed-in endpoints ---------------- */

// GET /api/auth/me
exports.me = asyncHandler(async (req, res) => {
    res.json({ user: req.user });
});

// PUT /api/auth/me  (also used by "Complete your profile")
exports.updateProfile = asyncHandler(async (req, res) => {
    const data = cleanProfile(req.body);
    checkDob(data.dob);
    if (req.user.role === "customer" && req.body.completing) {
        const missing = PROFILE_FIELDS.filter(key => !(data[key] ?? req.user[key]));
        if (missing.length) throw new ApiError(400, "Please fill in all the details.");
    }
    req.user.set(data);
    await req.user.save();
    res.json({ message: "Profile updated.", user: req.user });
});

// POST /api/auth/me/email  body: { email } - sends a code to the NEW address
exports.requestEmailChange = asyncHandler(async (req, res) => {
    const result = await checkEmail(req.body.email);
    if (!result.ok) throw new ApiError(400, result.reason);
    if (result.email === req.user.email) throw new ApiError(400, "That's already your email.");
    if (await User.exists({ email: result.email })) throw new ApiError(409, "That email is already used by another account.");
    if (req.user.googleId) throw new ApiError(400, "This account is linked to Google, so its email can't be changed here.");

    await issueOtp(req.user, { purpose: "change-email", email: result.email, meta: { email: result.email } });
    res.json({ message: `We've sent a code to ${result.email}.` });
});

// POST /api/auth/me/email/confirm  body: { code }
exports.confirmEmailChange = asyncHandler(async (req, res) => {
    const token = await consumeOtp(req.user, "change-email", req.body.code);
    const email = token.meta && token.meta.email;
    if (!email) throw new ApiError(400, "Please request a new code.");
    if (await User.exists({ email, _id: { $ne: req.user._id } })) throw new ApiError(409, "That email is already used by another account.");
    req.user.email = email;
    await req.user.save();
    res.json({ message: "Email updated.", user: req.user });
});

// PUT /api/auth/me/password  - change, or SET for Google-only accounts
exports.changePassword = asyncHandler(async (req, res) => {
    const { currentPassword, newPassword, confirmPassword } = req.body;
    const user = await User.findById(req.user._id).select("+passwordHash +tokenVersion");

    if (user.passwordHash && !(await user.checkPassword(String(currentPassword || "")))) {
        throw new ApiError(400, "Current password is incorrect.");
    }
    if (!User.isStrongPassword(newPassword)) throw new ApiError(400, "New password must be at least 8 characters and include a letter and a number.");
    if (confirmPassword !== undefined && newPassword !== confirmPassword) throw new ApiError(400, "New passwords do not match.");
    if (user.passwordHash && newPassword === currentPassword) throw new ApiError(400, "New password must be different from your current password.");

    const wasSet = Boolean(user.passwordHash);
    await user.setPassword(newPassword);
    await user.save();
    res.json({ message: wasSet ? "Password updated successfully." : "Password set. You can now also sign in with email and password.", user });
});

// PATCH /api/auth/me/settings
exports.updateSettings = asyncHandler(async (req, res) => {
    const data = pick(req.body, ["theme", "notifications", "emailUpdates"]);
    Object.entries(data).forEach(([key, value]) => req.user.set(`settings.${key}`, value));
    await req.user.save();
    res.json({ settings: req.user.settings });
});
