const mongoose = require("mongoose");
const toJSON = require("./plugins/toJSON");
const { requiredDate, isTimeString } = require("../utils/dates");

const CATEGORIES = ["Service", "Insurance", "PUC", "RC", "Tyres", "Battery", "Other"];

const reminderSchema = new mongoose.Schema(
    {
        user: { type: mongoose.Schema.Types.ObjectId, ref: "User", required: true, index: true },
        title: { type: String, required: [true, "Reminder title is required"], trim: true, maxlength: 120 },
        vehicle: { type: mongoose.Schema.Types.ObjectId, ref: "Vehicle", default: null },
        vehicleName: { type: String, default: "" },
        category: { type: String, enum: CATEGORIES, default: "Service" },
        date: { type: String, required: [true, "Due date is required"], validate: requiredDate },
        time: {
            type: String,
            default: "09:00",
            validate: { validator: v => !v || isTimeString(v), message: "Time must be HH:MM" }
        },
        notes: { type: String, default: "", trim: true, maxlength: 1000 },
        notify: { type: Boolean, default: true },
        completed: { type: Boolean, default: false },
        // Set once the browser notification has been shown, so it fires once.
        notifiedAt: { type: Date, default: null }
    },
    { timestamps: true }
);

reminderSchema.plugin(toJSON);

reminderSchema.statics.CATEGORIES = CATEGORIES;

module.exports = mongoose.model("Reminder", reminderSchema);
