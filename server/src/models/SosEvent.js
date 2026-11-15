const mongoose = require("mongoose");
const toJSON = require("./plugins/toJSON");

const TYPES = [
    "General Roadside Assistance",
    "Flat Tyre",
    "Dead Battery",
    "Engine Problem",
    "Fuel Assistance",
    "Vehicle Towing",
    "Other Emergency",
    "Quick SOS"
];

/**
 * SOS lifecycle:  Searching ──a nearby garage accepts──> Assigned ──> Resolved
 *                     └──────────── customer cancels ────────────> Cancelled
 */
const STATUSES = ["Searching", "Assigned", "Resolved", "Cancelled"];
const ACTIVE = ["Searching", "Assigned"];

const sosSchema = new mongoose.Schema(
    {
        user: { type: mongoose.Schema.Types.ObjectId, ref: "User", required: true, index: true },
        type: { type: String, enum: TYPES, default: "General Roadside Assistance" },
        details: { type: String, default: "", trim: true, maxlength: 1000 },
        source: { type: String, enum: ["sos-page", "dashboard"], default: "sos-page" },
        vehicle: { type: mongoose.Schema.Types.ObjectId, ref: "Vehicle", default: null },
        vehicleName: { type: String, default: "" },
        vehicleNumber: { type: String, default: "" },
        customerName: { type: String, default: "" },
        customerPhone: { type: String, default: "" },
        location: {
            type: new mongoose.Schema(
                {
                    latitude: { type: Number, required: true, min: -90, max: 90 },
                    longitude: { type: Number, required: true, min: -180, max: 180 },
                    accuracy: { type: Number, default: null }
                },
                { _id: false }
            ),
            default: null
        },
        status: { type: String, enum: STATUSES, default: "Searching", index: true },

        // Filled when a garage accepts
        assignedGarage: { type: mongoose.Schema.Types.ObjectId, ref: "Garage", default: null },
        assignedMechanic: { type: mongoose.Schema.Types.ObjectId, ref: "User", default: null },
        garageName: { type: String, default: "" },
        garagePhone: { type: String, default: "" },
        assignedAt: { type: Date, default: null },
        resolvedAt: { type: Date, default: null },
        resolvedBy: { type: String, default: "" },
        // Garages that were alerted / declined
        notifiedGarages: { type: [mongoose.Schema.Types.ObjectId], default: [] },
        declinedGarages: { type: [mongoose.Schema.Types.ObjectId], default: [] }
    },
    { timestamps: true }
);

sosSchema.virtual("time").get(function getTime() {
    return this.createdAt;
});

sosSchema.plugin(toJSON);
sosSchema.statics.TYPES = TYPES;
sosSchema.statics.STATUSES = STATUSES;
sosSchema.statics.ACTIVE = ACTIVE;

module.exports = mongoose.model("SosEvent", sosSchema);
