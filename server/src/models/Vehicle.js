const mongoose = require("mongoose");
const toJSON = require("./plugins/toJSON");
const { optionalDate, requiredDate } = require("../utils/dates");
const { computeVehicleHealth } = require("../utils/health");

const FUEL_TYPES = ["Petrol", "Diesel", "Electric", "CNG"];

const vehicleSchema = new mongoose.Schema(
    {
        user: { type: mongoose.Schema.Types.ObjectId, ref: "User", required: true, index: true },
        name: { type: String, required: [true, "Vehicle model is required"], trim: true, maxlength: 80 },
        number: {
            type: String,
            required: [true, "Registration number is required"],
            trim: true,
            uppercase: true,
            maxlength: 20
        },
        fuel: { type: String, enum: FUEL_TYPES, default: "Petrol" },
        insurance: { type: String, required: [true, "Insurance expiry is required"], validate: requiredDate },
        mileage: { type: Number, required: [true, "Current mileage is required"], min: [0, "Mileage can't be negative"] },
        status: { type: String, default: "Active" },

        // Health inputs (all optional)
        lastServiceDate: { type: String, default: "", validate: optionalDate },
        lastServiceMileage: { type: Number, default: null, min: [0, "Service mileage can't be negative"] },
        tyresChangedDate: { type: String, default: "", validate: optionalDate },
        brakesChangedDate: { type: String, default: "", validate: optionalDate },
        batteryChangedDate: { type: String, default: "", validate: optionalDate },

        // Exactly one vehicle per user is "active" (shown on the dashboard,
        // used by SOS and the AI assistant).
        active: { type: Boolean, default: false }
    },
    { timestamps: true }
);

// The same registration number can't be added twice to one garage.
vehicleSchema.index({ user: 1, number: 1 }, { unique: true });

vehicleSchema.virtual("health").get(function getHealth() {
    return computeVehicleHealth(this);
});

vehicleSchema.virtual("label").get(function getLabel() {
    return `${this.name}${this.number ? ` - ${this.number}` : ""}`;
});

vehicleSchema.path("lastServiceMileage").validate(function serviceMileageCheck(value) {
    if (value === null || value === undefined) return true;
    return this.mileage === undefined || this.mileage === null || value <= this.mileage;
}, "Mileage at last service can't be more than the current mileage");

vehicleSchema.plugin(toJSON);

vehicleSchema.statics.FUEL_TYPES = FUEL_TYPES;

module.exports = mongoose.model("Vehicle", vehicleSchema);
