const mongoose = require("mongoose");
const multer = require("multer");
const env = require("../config/env");
const { ApiError } = require("../utils/http");

function notFound(req, res, next) {
    next(new ApiError(404, `Route not found: ${req.method} ${req.originalUrl}`));
}

// Turns every kind of error into a clean JSON response: { message, details? }
// eslint-disable-next-line no-unused-vars
function errorHandler(err, req, res, next) {
    let status = err.status || 500;
    let message = err.message || "Something went wrong.";
    let details = err.details;

    if (err instanceof mongoose.Error.ValidationError) {
        status = 400;
        details = Object.values(err.errors).map(e => e.message);
        message = details[0] || "Invalid data.";
    } else if (err instanceof mongoose.Error.CastError) {
        status = 400;
        message = `Invalid ${err.path}.`;
    } else if (err && err.code === 11000) {
        status = 409;
        const field = Object.keys(err.keyPattern || err.keyValue || {}).filter(k => k !== "user")[0];
        message = field === "email"
            ? "Email already registered."
            : field === "number"
                ? "A vehicle with this registration number is already in your garage."
                : "This record already exists.";
    } else if (err instanceof multer.MulterError) {
        status = 400;
        message = err.code === "LIMIT_FILE_SIZE"
            ? `File must be smaller than ${Math.round(env.maxFileBytes / (1024 * 1024))} MB.`
            : err.message;
    } else if (err.type === "entity.parse.failed") {
        status = 400;
        message = "Request body is not valid JSON.";
    } else if (!(err instanceof ApiError) && status === 500) {
        console.error(err);
        if (env.nodeEnv === "production") message = "Something went wrong on our side.";
    }

    const body = { message };
    if (details && !Array.isArray(details) && typeof details === "object") Object.assign(body, details);
    else if (details) body.details = details;
    res.status(status).json(body);
}

module.exports = { notFound, errorHandler };
