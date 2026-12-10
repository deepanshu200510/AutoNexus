const jwt = require("jsonwebtoken");
const env = require("../config/env");
const User = require("../models/User");
const { ApiError, asyncHandler } = require("../utils/http");

function signToken(user) {
    return jwt.sign({ sub: String(user._id), role: user.role, v: user.tokenVersion || 0 }, env.jwtSecret, { expiresIn: env.jwtExpiresIn });
}

/**
 * AUTHENTICATION - who are you?
 * Requires "Authorization: Bearer <token>" and loads req.user.
 */
const requireAuth = asyncHandler(async (req, res, next) => {
    const header = req.headers.authorization || "";
    const [scheme, token] = header.split(" ");
    if (scheme !== "Bearer" || !token) throw new ApiError(401, "Please sign in to continue.");

    let payload;
    try {
        payload = jwt.verify(token, env.jwtSecret);
    } catch {
        throw new ApiError(401, "Your session has expired. Please sign in again.");
    }

    const user = await User.findById(payload.sub).select("+tokenVersion");
    if (!user) throw new ApiError(401, "This account no longer exists.");
    if ((payload.v || 0) !== (user.tokenVersion || 0)) throw new ApiError(401, "Your password was changed. Please sign in again.");
    if (user.status === "blocked") throw new ApiError(403, `This account has been blocked${user.blockedReason ? `: ${user.blockedReason}` : "."}`, { code: "BLOCKED" });
    if (!user.emailVerified) throw new ApiError(403, "Please verify your email first.", { code: "EMAIL_NOT_VERIFIED" });

    req.user = user;
    next();
});

/**
 * AUTHORIZATION - are you allowed here?
 * requireRole("admin") / requireRole("customer", "admin") ...
 * A customer calling a mechanic or admin API gets 403, even if they guess the URL.
 */
function requireRole(...roles) {
    return (req, res, next) => {
        if (!req.user || !roles.includes(req.user.role)) {
            return next(new ApiError(403, "You don't have permission to do that."));
        }
        next();
    };
}

// Customers must finish their profile (Google sign-ups) before using the app.
function requireCompleteProfile(req, res, next) {
    if (req.user.role === "customer" && !req.user.profileComplete) {
        return next(new ApiError(403, "Please complete your profile first.", { code: "PROFILE_INCOMPLETE" }));
    }
    next();
}

module.exports = { requireAuth, requireRole, requireCompleteProfile, signToken };
