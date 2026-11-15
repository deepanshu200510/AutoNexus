const mongoose = require("mongoose");
const toJSON = require("./plugins/toJSON");
const { optionalDate } = require("../utils/dates");

const CATEGORIES = ["Insurance", "RC", "PUC", "License", "Service", "Other"];

const documentSchema = new mongoose.Schema(
    {
        user: { type: mongoose.Schema.Types.ObjectId, ref: "User", required: true, index: true },
        name: { type: String, required: [true, "Document name is required"], trim: true, maxlength: 120 },
        category: { type: String, enum: CATEGORIES, default: "Other" },

        // Linked by id, not by name (renaming a vehicle used to orphan its documents).
        vehicle: { type: mongoose.Schema.Types.ObjectId, ref: "Vehicle", default: null },
        // Snapshot of the vehicle label, kept if the vehicle is later deleted.
        vehicleName: { type: String, default: "" },

        issue: { type: String, default: "", validate: optionalDate },
        expiry: { type: String, default: "", validate: optionalDate },

        // File metadata. The file itself lives on disk (Multer), not in MongoDB.
        fileName: { type: String, required: true },
        fileType: { type: String, required: true },
        size: { type: Number, required: true },
        storagePath: { type: String, required: true, private: true }
    },
    { timestamps: true }
);

documentSchema.path("expiry").validate(function expiryAfterIssue(value) {
    if (!value || !this.issue) return true;
    return value >= this.issue;
}, "Expiry date can't be before the issue date");

documentSchema.plugin(toJSON);

documentSchema.statics.CATEGORIES = CATEGORIES;

module.exports = mongoose.model("Document", documentSchema);
