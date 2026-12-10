const mongoose = require("mongoose");
const toJSON = require("./plugins/toJSON");
const { isTimeString } = require("../utils/dates");

const SERVICE_CATEGORIES = ["car_repair", "engine", "tyres", "battery", "oil", "ac", "electrical", "body", "car_wash", "towing", "other"];

const fileSchema = new mongoose.Schema(
    {
        kind: { type: String, enum: ["photo", "document"], required: true },
        label: { type: String, default: "", trim: true, maxlength: 80 },
        fileName: { type: String, required: true },
        fileType: { type: String, required: true },
        size: { type: Number, required: true },
        storagePath: { type: String, required: true, private: true }
    },
    { timestamps: true }
);
fileSchema.plugin(toJSON);

const time = { type: String, default: "", validate: { validator: v => !v || isTimeString(v), message: "Time must be HH:MM" } };

const hoursSchema = new mongoose.Schema(
    {
        day: { type: Number, min: 0, max: 6, required: true }, // 0 = Sunday
        open: { type: Boolean, default: true },
        start: { ...time, default: "09:00" },
        end: { ...time, default: "19:00" },
        breakStart: time,
        breakEnd: time
    },
    { _id: false }
);

const serviceSchema = new mongoose.Schema({
    name: { type: String, required: [true, "Service name is required"], trim: true, maxlength: 60 },
    category: { type: String, enum: SERVICE_CATEGORIES, default: "car_repair" },
    priceMin: { type: Number, min: 0, default: 0 },
    priceMax: { type: Number, min: 0, default: 0 },
    durationMins: { type: Number, min: 15, max: 600, default: 60 }, // used for capacity
    active: { type: Boolean, default: true }
});
serviceSchema.plugin(toJSON);

function defaultHours() {
    return [0, 1, 2, 3, 4, 5, 6].map(day => ({ day, open: day !== 0, start: "09:00", end: "19:00", breakStart: "13:00", breakEnd: "14:00" }));
}

const garageSchema = new mongoose.Schema(
    {
        user: { type: mongoose.Schema.Types.ObjectId, ref: "User", required: true, unique: true },

        garageName: { type: String, required: [true, "Garage name is required"], trim: true, maxlength: 80 },
        ownerName: { type: String, required: [true, "Owner name is required"], trim: true, maxlength: 80 },
        phone: { type: String, required: [true, "Phone is required"], trim: true, match: [/^\+?[0-9\s-]{7,20}$/, "Invalid phone number"] },
        description: { type: String, default: "", trim: true, maxlength: 600 },
        address: { type: String, required: [true, "Address is required"], trim: true, maxlength: 200 },
        city: { type: String, default: "", trim: true, maxlength: 80 },
        // Map pin. Stored as plain numbers so nearby search works on any MongoDB.
        lat: { type: Number, required: [true, "Please drop a pin on the map"], min: -90, max: 90 },
        lng: { type: Number, required: [true, "Please drop a pin on the map"], min: -180, max: 180 },

        photos: { type: [fileSchema], default: [] },
        documents: { type: [fileSchema], default: [] },

        // Admin review
        approvalStatus: { type: String, enum: ["pending", "approved", "rejected", "suspended"], default: "pending", index: true },
        rejectionReason: { type: String, default: "" },
        suspendedReason: { type: String, default: "" },
        submittedAt: { type: Date, default: Date.now },
        reviewedAt: { type: Date, default: null },
        reviewedBy: { type: mongoose.Schema.Types.ObjectId, ref: "User", default: null },

        // Running the garage
        services: { type: [serviceSchema], default: [] },
        workingHours: { type: [hoursSchema], default: defaultHours },
        capacity: { type: Number, min: [1, "Capacity must be at least 1"], max: [50, "Capacity can be at most 50"], default: 2 },
        availability: { type: String, enum: ["open", "temporarily_closed", "permanently_closed"], default: "open" },
        closedUntil: { type: Date, default: null },
        closedReason: { type: String, default: "", maxlength: 200 },
        acceptsSos: { type: Boolean, default: true },

        ratingAvg: { type: Number, default: 0 },
        ratingCount: { type: Number, default: 0 },
        completedJobs: { type: Number, default: 0 }
    },
    { timestamps: true }
);

garageSchema.index({ approvalStatus: 1, lat: 1, lng: 1 });

garageSchema.plugin(toJSON);
garageSchema.statics.SERVICE_CATEGORIES = SERVICE_CATEGORIES;
garageSchema.statics.defaultHours = defaultHours;

module.exports = mongoose.model("Garage", garageSchema);
