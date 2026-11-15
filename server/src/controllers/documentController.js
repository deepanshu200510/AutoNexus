const path = require("path");
const fs = require("fs");
const Document = require("../models/Document");
const env = require("../config/env");
const { removeFile } = require("../middleware/upload");
const { resolveVehicle } = require("./vehicleController");
const { ApiError, asyncHandler, pick } = require("../utils/http");

const FIELDS = ["name", "category", "issue", "expiry"];

async function findOwned(userId, id) {
    const doc = await Document.findOne({ _id: id, user: userId });
    if (!doc) throw new ApiError(404, "Document not found.");
    return doc;
}

async function storageUsed(userId, excludeId) {
    const match = { user: userId };
    if (excludeId) match._id = { $ne: excludeId };
    const [row] = await Document.aggregate([{ $match: match }, { $group: { _id: null, total: { $sum: "$size" } } }]);
    return row ? row.total : 0;
}

function storagePathFor(file) {
    // Stored relative to the uploads folder so the project can be moved.
    return path.relative(env.uploadDir, file.path);
}

function absolutePath(doc) {
    const full = path.resolve(env.uploadDir, doc.storagePath);
    // Defence in depth: never serve anything outside the uploads folder.
    if (!full.startsWith(env.uploadDir + path.sep)) throw new ApiError(400, "Invalid file path.");
    return full;
}

// GET /api/documents
exports.list = asyncHandler(async (req, res) => {
    const documents = await Document.find({ user: req.user._id }).sort({ createdAt: -1 });
    const used = documents.reduce((sum, d) => sum + (d.size || 0), 0);
    res.json({ documents, storage: { used, limit: env.maxStorageBytes } });
});

// POST /api/documents   (multipart/form-data, file field: "file")
exports.create = asyncHandler(async (req, res) => {
    const file = req.file;
    try {
        if (!file) throw new ApiError(400, "Please select a document.");

        const used = await storageUsed(req.user._id);
        if (used + file.size > env.maxStorageBytes) {
            throw new ApiError(400, "Your document locker is full. Delete a document to free up space.");
        }

        const { vehicle, vehicleName } = await resolveVehicle(req.user._id, req.body.vehicle, { required: true });
        const doc = new Document({
            ...pick(req.body, FIELDS),
            user: req.user._id,
            vehicle,
            vehicleName,
            fileName: file.originalname,
            fileType: file.mimetype,
            size: file.size,
            storagePath: storagePathFor(file)
        });
        await doc.save();
        res.status(201).json({ message: "Document uploaded successfully.", document: doc });
    } catch (err) {
        // Don't leave orphaned files on disk when validation fails.
        if (file) await removeFile(file.path);
        throw err;
    }
});

// PUT /api/documents/:id   (multipart/form-data, file optional)
exports.update = asyncHandler(async (req, res) => {
    const file = req.file;
    try {
        const doc = await findOwned(req.user._id, req.params.id);
        doc.set(pick(req.body, FIELDS));

        if ("vehicle" in req.body) {
            const { vehicle, vehicleName } = await resolveVehicle(req.user._id, req.body.vehicle, { required: true });
            doc.vehicle = vehicle;
            doc.vehicleName = vehicleName;
        }

        let oldFile = null;
        if (file) {
            const used = await storageUsed(req.user._id, doc._id);
            if (used + file.size > env.maxStorageBytes) {
                throw new ApiError(400, "Your document locker is full. Delete a document to free up space.");
            }
            oldFile = absolutePath(doc);
            doc.set({ fileName: file.originalname, fileType: file.mimetype, size: file.size, storagePath: storagePathFor(file) });
        }

        await doc.save();
        if (oldFile) await removeFile(oldFile);
        res.json({ message: "Document updated successfully.", document: doc });
    } catch (err) {
        if (file) await removeFile(file.path);
        throw err;
    }
});

// DELETE /api/documents/:id
exports.remove = asyncHandler(async (req, res) => {
    const doc = await findOwned(req.user._id, req.params.id);
    const filePath = absolutePath(doc);
    await doc.deleteOne();
    await removeFile(filePath);
    res.json({ message: "Document deleted." });
});

// GET /api/documents/:id/file   (?download=1 to force a download)
exports.file = asyncHandler(async (req, res) => {
    const doc = await findOwned(req.user._id, req.params.id);
    const filePath = absolutePath(doc);

    try {
        await fs.promises.access(filePath);
    } catch {
        throw new ApiError(404, "The file for this document is missing. Please upload it again.");
    }

    const disposition = req.query.download ? "attachment" : "inline";
    const safeName = encodeURIComponent(doc.fileName);
    res.setHeader("Content-Type", doc.fileType);
    res.setHeader("Content-Disposition", `${disposition}; filename*=UTF-8''${safeName}`);
    res.setHeader("X-Content-Type-Options", "nosniff");
    res.setHeader("Cache-Control", "private, no-store");
    res.sendFile(filePath);
});
