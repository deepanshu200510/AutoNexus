/**
 * Small HTTP helpers shared by every controller.
 */

class ApiError extends Error {
    constructor(status, message, details) {
        super(message);
        this.status = status;
        this.details = details;
    }
}

// Express 4 does not catch rejected promises from async handlers on its own,
// so every async route is wrapped with this to forward errors to the
// central error handler instead of crashing / hanging the request.
const asyncHandler = fn => (req, res, next) => Promise.resolve(fn(req, res, next)).catch(next);

// Copies only the listed keys that were actually sent. Protects against
// mass-assignment (a client can't set `user`, `_id`, etc. on a document).
function pick(source, keys) {
    const out = {};
    keys.forEach(key => {
        if (source && Object.prototype.hasOwnProperty.call(source, key)) out[key] = source[key];
    });
    return out;
}

module.exports = { ApiError, asyncHandler, pick };
