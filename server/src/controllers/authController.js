const User = require("../models/User");
const { signToken } = require("../middleware/auth");
const { ApiError, asyncHandler, pick } = require("../utils/http");
const { isDateString, todayString } = require("../utils/dates");
const { checkEmail } = require("../utils/emailCheck");
const { removeFile, relativePath, storedPath } = require("../middleware/upload");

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

/* ---------------- Public endpoints ---------------- */

// POST /api/auth/check-email - live "is this email real?" check while typing
exports.checkEmail = asyncHandler(async (req, res) => {
    const result = await checkEmail(req.body.email);
    if (!result.ok) return res.json({ ok: false, reason: result.reason });
    const taken = await User.exists({ email: result.email });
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

    if (await User.exists({ email })) throw new ApiError(409, "Email already registered. Try signing in.", { field: "email" });

    const user = new User({ ...data, email, role, emailVerified: true });
    await user.setPassword(password);
    await user.save();
    res.status(201).json({ message: "Account created.", ...authResponse(user) });
});

// POST /api/auth/login
exports.login = asyncHandler(async (req, res) => {
    const email = String(req.body.email || "").trim().toLowerCase();
    const password = String(req.body.password || "");
    if (!email || !password) throw new ApiError(400, "Please enter your email and password.");

    const user = await User.findOne({ email }).select("+passwordHash +tokenVersion");
    if (!user || !(await user.checkPassword(password))) throw new ApiError(401, "Invalid email or password.");
    if (user.status === "blocked") throw new ApiError(403, `This account has been blocked${user.blockedReason ? `: ${user.blockedReason}` : "."}`, { code: "BLOCKED" });

    res.json({ message: "Login successful.", ...authResponse(user) });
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

// PATCH /api/auth/me/email  body: { email, password }  - password confirms it's really you
exports.changeEmail = asyncHandler(async (req, res) => {
    const result = await checkEmail(req.body.email);
    if (!result.ok) throw new ApiError(400, result.reason);
    if (result.email === req.user.email) throw new ApiError(400, "That's already your email.");
    const user = await User.findById(req.user._id).select("+passwordHash");
    if (!(await user.checkPassword(String(req.body.password || "")))) throw new ApiError(400, "Your password is incorrect.");
    if (await User.exists({ email: result.email, _id: { $ne: user._id } })) throw new ApiError(409, "That email is already used by another account.");
    user.email = result.email;
    await user.save();
    res.json({ message: "Email updated.", user });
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

/* ---------------- Profile photo (Multer) ---------------- */

// POST /api/auth/me/avatar   multipart field "avatar" (JPG, PNG or WEBP, max 3 MB)
exports.uploadAvatar = asyncHandler(async (req, res) => {
    if (!req.file) throw new ApiError(400, "Choose a photo to upload.");
    const old = req.user.avatarFile;
    req.user.avatarFile = relativePath(req.file);
    req.user.avatar = `/api/avatars/${req.user.id}?v=${Date.now()}`;
    await req.user.save();
    if (old) await removeFile(storedPath(old));
    res.json({ message: "Profile photo updated.", user: req.user });
});

// DELETE /api/auth/me/avatar
exports.removeAvatar = asyncHandler(async (req, res) => {
    if (req.user.avatarFile) await removeFile(storedPath(req.user.avatarFile));
    req.user.avatarFile = "";
    req.user.avatar = "";
    await req.user.save();
    res.json({ message: "Profile photo removed.", user: req.user });
});

// GET /api/avatars/:userId  (public, so <img> tags can load it without a token)
exports.avatar = asyncHandler(async (req, res) => {
    const user = /^[a-f0-9]{24}$/i.test(req.params.userId) ? await User.findById(req.params.userId).select("avatarFile") : null;
    if (!user || !user.avatarFile) throw new ApiError(404, "No photo.");
    const full = storedPath(user.avatarFile);
    const ext = full.split(".").pop().toLowerCase();
    res.setHeader("Content-Type", { png: "image/png", webp: "image/webp" }[ext] || "image/jpeg");
    res.setHeader("X-Content-Type-Options", "nosniff");
    res.setHeader("Cache-Control", "public, max-age=86400");
    res.sendFile(full, err => err && !res.headersSent && res.status(404).end());
});
