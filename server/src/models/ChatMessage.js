const mongoose = require("mongoose");
const toJSON = require("./plugins/toJSON");

const chatMessageSchema = new mongoose.Schema(
    {
        user: { type: mongoose.Schema.Types.ObjectId, ref: "User", required: true, index: true },
        sender: { type: String, enum: ["user", "ai"], required: true },
        text: { type: String, required: true, maxlength: 5000 },
        // AI replies only:
        source: { type: String, enum: ["ai", "rules", ""], default: "" }, // Gemini or the built-in assistant
        topic: { type: String, default: "" }, // remembered for follow-up questions
        category: { type: String, default: "" },
        actions: { type: [mongoose.Schema.Types.Mixed], default: [] }, // buttons under the reply
        cards: { type: [mongoose.Schema.Types.Mixed], default: [] } // mechanics found for the user
    },
    { timestamps: true }
);

chatMessageSchema.plugin(toJSON);

module.exports = mongoose.model("ChatMessage", chatMessageSchema);
