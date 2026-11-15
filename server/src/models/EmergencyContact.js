const mongoose = require("mongoose");
const toJSON = require("./plugins/toJSON");

const contactSchema = new mongoose.Schema(
    {
        user: { type: mongoose.Schema.Types.ObjectId, ref: "User", required: true, index: true },
        name: { type: String, required: [true, "Contact name is required"], trim: true, maxlength: 80 },
        phone: {
            type: String,
            required: [true, "Phone number is required"],
            trim: true,
            match: [/^\+?[0-9\s-]{7,20}$/, "Invalid phone number"]
        },
        relation: { type: String, required: [true, "Relationship is required"], trim: true, maxlength: 40 }
    },
    { timestamps: true }
);

contactSchema.plugin(toJSON);

module.exports = mongoose.model("EmergencyContact", contactSchema);
