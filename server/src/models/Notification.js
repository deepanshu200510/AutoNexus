const mongoose = require("mongoose");
const toJSON = require("./plugins/toJSON");

// Stored notifications (booking updates, SOS, garage approval...). Reminder and
// document-expiry notices are calculated live from those collections instead.
const notificationSchema = new mongoose.Schema(
    {
        user: { type: mongoose.Schema.Types.ObjectId, ref: "User", required: true, index: true },
        type: { type: String, default: "AutoNexus" },
        title: { type: String, required: true },
        detail: { type: String, default: "" },
        link: { type: String, default: "" },
        read: { type: Boolean, default: false }
    },
    { timestamps: true }
);

notificationSchema.plugin(toJSON);

module.exports = mongoose.model("Notification", notificationSchema);
