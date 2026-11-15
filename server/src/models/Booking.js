const mongoose = require("mongoose");
const toJSON = require("./plugins/toJSON");
const { requiredDate, optionalDate, isTimeString } = require("../utils/dates");

/**
 * Booking lifecycle
 *   Requested ──accept──> Accepted ──(doorstep: on the way)──> OnTheWay ──start──> InProgress ──complete──> Completed
 *       │  └──propose time──> TimeProposed ──customer accepts──> Accepted
 *       ├──reject──> Rejected
 *       ├──no answer in 15 min──> Expired
 *       └──cancel (customer or mechanic, before InProgress)──> Cancelled
 */
const STATUSES = ["Requested", "TimeProposed", "Accepted", "OnTheWay", "InProgress", "Completed", "Rejected", "Expired", "Cancelled"];
const ACTIVE_STATUSES = ["Requested", "TimeProposed", "Accepted", "OnTheWay", "InProgress"];

const point = new mongoose.Schema(
    {
        lat: { type: Number, min: -90, max: 90, required: true },
        lng: { type: Number, min: -180, max: 180, required: true },
        address: { type: String, default: "", trim: true, maxlength: 200 }
    },
    { _id: false }
);

const timeField = (required) => ({
    type: String,
    default: required ? undefined : "",
    required: required ? [true, "Time is required"] : false,
    validate: { validator: v => !v || isTimeString(v), message: "Time must be HH:MM" }
});

const bookingSchema = new mongoose.Schema(
    {
        user: { type: mongoose.Schema.Types.ObjectId, ref: "User", required: true, index: true },
        garage: { type: mongoose.Schema.Types.ObjectId, ref: "Garage", index: true },
        mechanicUser: { type: mongoose.Schema.Types.ObjectId, ref: "User", index: true },

        // Snapshots so history stays readable even if the garage changes later
        mechanicId: { type: String, default: "" },
        mechanic: { type: String, required: [true, "Mechanic is required"], trim: true },
        area: { type: String, default: "" },
        garagePhone: { type: String, default: "" },

        serviceId: { type: String, default: "" },
        service: { type: String, required: [true, "Service is required"], trim: true },
        priceMin: { type: Number, default: 0 },
        priceMax: { type: Number, default: 0 },
        durationMins: { type: Number, default: 60 },

        vehicle: { type: mongoose.Schema.Types.ObjectId, ref: "Vehicle", default: null },
        vehicleName: { type: String, default: "" },
        customerName: { type: String, default: "" },
        customerPhone: { type: String, default: "" },

        // Where the work happens: at the garage ("workshop") or at the customer ("doorstep").
        serviceMode: { type: String, enum: ["workshop", "doorstep"], default: "workshop" },
        serviceLocation: { type: point, default: null }, // doorstep: where the mechanic should come
        customerLocation: { type: point, default: null }, // where the customer was when they booked
        distanceKm: { type: Number, default: null }, // garage/mechanic base -> customer
        doorstepFee: { type: Number, default: 0 },
        onTheWayAt: { type: Date, default: null },
        // "Set next service reminder" after a completed job
        followUpReminder: { type: mongoose.Schema.Types.ObjectId, ref: "Reminder", default: null },
        followUpSkipped: { type: Boolean, default: false },

        // What the customer asked for
        date: { type: String, required: [true, "Booking date is required"], validate: requiredDate },
        time: timeField(true),
        timeMode: { type: String, enum: ["strict", "flexible"], default: "strict" },
        flexMinutes: { type: Number, min: 0, max: 60, default: 0 },

        // What the mechanic confirmed / proposed
        confirmedDate: { type: String, default: "", validate: optionalDate },
        confirmedTime: timeField(false),
        proposedDate: { type: String, default: "", validate: optionalDate },
        proposedTime: timeField(false),
        proposalNote: { type: String, default: "", maxlength: 300 },

        status: { type: String, enum: STATUSES, default: "Requested", index: true },
        expiresAt: { type: Date, default: null },
        rejectionReason: { type: String, default: "", maxlength: 300 },
        cancelledBy: { type: String, enum: ["", "customer", "mechanic", "system", "admin"], default: "" },
        cancelReason: { type: String, default: "", maxlength: 300 },
        startedAt: { type: Date, default: null },
        completedAt: { type: Date, default: null },

        amount: { type: Number, default: 0, min: [0, "Amount can't be negative"] },
        finalNotes: { type: String, default: "", maxlength: 1000 },
        notes: { type: String, default: "", trim: true, maxlength: 1000 },

        timeline: {
            type: [{
                _id: false,
                status: String,
                at: { type: Date, default: Date.now },
                by: { type: String, default: "system" },
                note: { type: String, default: "" }
            }],
            default: []
        },

        // Only customers with a COMPLETED booking can review, so ratings are real.
        rating: { type: Number, default: null, min: 1, max: 5 },
        review: {
            comment: { type: String, default: "", maxlength: 1000 },
            createdAt: { type: Date, default: null },
            reply: { type: String, default: "", maxlength: 1000 },
            hidden: { type: Boolean, default: false }, // hidden by an admin (abusive/fake); not counted in ratings
            hiddenReason: { type: String, default: "" },
            repliedAt: { type: Date, default: null }
        }
    },
    { timestamps: true }
);

bookingSchema.index({ garage: 1, status: 1, date: 1 });

bookingSchema.methods.log = function log(status, by, note = "") {
    this.timeline.push({ status, by, note, at: new Date() });
};

bookingSchema.plugin(toJSON);
bookingSchema.statics.STATUSES = STATUSES;
bookingSchema.statics.ACTIVE_STATUSES = ACTIVE_STATUSES;

module.exports = mongoose.model("Booking", bookingSchema);
