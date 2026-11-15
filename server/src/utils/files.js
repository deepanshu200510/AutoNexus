const fs = require("fs");
const { storedPath } = require("../middleware/upload");
const { ApiError } = require("./http");

// Streams a stored upload to the browser (inline preview or ?download=1).
async function sendStoredFile(res, file, download = false) {
    const full = storedPath(file.storagePath);
    try {
        await fs.promises.access(full);
    } catch {
        throw new ApiError(404, "This file is missing on the server.");
    }
    res.setHeader("Content-Type", file.fileType);
    res.setHeader("Content-Disposition", `${download ? "attachment" : "inline"}; filename*=UTF-8''${encodeURIComponent(file.fileName)}`);
    res.setHeader("X-Content-Type-Options", "nosniff");
    res.setHeader("Cache-Control", "private, no-store");
    res.sendFile(full);
}

module.exports = { sendStoredFile };
