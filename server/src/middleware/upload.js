const fs = require("fs");
const path = require("path");
const crypto = require("crypto");
const multer = require("multer");
const env = require("../config/env");
const { ApiError } = require("../utils/http");

const DOCUMENT_TYPES = {
    "application/pdf": [".pdf"],
    "image/jpeg": [".jpg", ".jpeg"],
    "image/png": [".png"]
};
const PHOTO_TYPES = {
    "image/jpeg": [".jpg", ".jpeg"],
    "image/png": [".png"],
    "image/webp": [".webp"]
};

// Each user gets their own folder: uploads/<userId>/<random-name>.<ext>
const storage = multer.diskStorage({
    destination(req, file, cb) {
        const dir = path.join(env.uploadDir, String(req.user._id));
        fs.mkdir(dir, { recursive: true }, err => cb(err, dir));
    },
    filename(req, file, cb) {
        const ext = path.extname(file.originalname).toLowerCase();
        cb(null, `${Date.now()}-${crypto.randomBytes(8).toString("hex")}${ext}`);
    }
});

// Checks BOTH the MIME type and the extension (either alone is easy to fake).
function filterFor(allowedByField) {
    return (req, file, cb) => {
        const allowed = allowedByField[file.fieldname];
        if (!allowed) return cb(new ApiError(400, `Unexpected file field "${file.fieldname}".`));
        const ext = path.extname(file.originalname).toLowerCase();
        const exts = allowed[file.mimetype];
        if (!exts || !exts.includes(ext)) {
            const names = ["photos", "avatar"].includes(file.fieldname) ? "JPG, PNG or WEBP images" : "PDF, JPG, JPEG and PNG files";
            return cb(new ApiError(400, `Only ${names} are allowed.`));
        }
        cb(null, true);
    };
}

// Vehicle documents (Documents page)
const documentUpload = multer({
    storage,
    fileFilter: filterFor({ file: DOCUMENT_TYPES }),
    limits: { fileSize: env.maxFileBytes, files: 1 }
});

// Garage application: up to 6 photos + 5 proof documents
const garageUpload = multer({
    storage,
    fileFilter: filterFor({ photos: PHOTO_TYPES, documents: DOCUMENT_TYPES }),
    limits: { fileSize: env.maxFileBytes, files: 11 }
}).fields([{ name: "photos", maxCount: 6 }, { name: "documents", maxCount: 5 }]);

// Profile photo: one image, up to 3 MB
const avatarUpload = multer({
    storage,
    fileFilter: filterFor({ avatar: PHOTO_TYPES }),
    limits: { fileSize: Math.min(env.maxFileBytes, 3 * 1024 * 1024), files: 1 }
}).single("avatar");

// Deletes a file without throwing (used for cleanup).
function removeFile(filePath) {
    if (!filePath) return Promise.resolve();
    return fs.promises.unlink(filePath).catch(() => {});
}

// All files Multer saved for this request (single or fields).
function uploadedFiles(req) {
    if (req.file) return [req.file];
    if (req.files && !Array.isArray(req.files)) return Object.values(req.files).flat();
    return Array.isArray(req.files) ? req.files : [];
}

// Safe absolute path of a stored file (never outside the uploads folder).
function storedPath(relative) {
    const full = path.resolve(env.uploadDir, relative);
    if (!full.startsWith(env.uploadDir + path.sep)) throw new ApiError(400, "Invalid file path.");
    return full;
}

function relativePath(file) {
    return path.relative(env.uploadDir, file.path);
}

module.exports = { documentUpload, garageUpload, avatarUpload, removeFile, uploadedFiles, storedPath, relativePath };
