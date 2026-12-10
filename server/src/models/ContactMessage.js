const mongoose = require("mongoose");
const toJSON = require("./plugins/toJSON");

// Messages sent from the landing page "Contact Us" form.
const contactMessageSchema = new mongoose.Schema(
    {
        name: { type: String, required: [true, "Name is required"], trim: true, maxlength: 80 },
        email: {
            type: String,
            required: [true, "Email is required"],
            trim: true,
            lowercase: true,
            match: [/^[^\s@]+@[^\s@]+\.[^\s@]+$/, "Invalid email address"]
        },
        vehicleModel: { type: String, default: "", trim: true, maxlength: 80 },
        message: { type: String, required: [true, "Please describe your issue"], trim: true, maxlength: 3000 },
        // Admin inbox
        read: { type: Boolean, default: false, index: true },
        archived: { type: Boolean, default: false },
        repliedAt: { type: Date, default: null }
    },
    { timestamps: true }
);

contactMessageSchema.plugin(toJSON);

module.exports = mongoose.model("ContactMessage", contactMessageSchema);
