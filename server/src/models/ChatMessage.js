const mongoose = require("mongoose");
const toJSON = require("./plugins/toJSON");

const chatMessageSchema = new mongoose.Schema(
    {
        user: { type: mongoose.Schema.Types.ObjectId, ref: "User", required: true, index: true },
        sender: { type: String, enum: ["user", "ai"], required: true },
        text: { type: String, required: true, maxlength: 5000 }
    },
    { timestamps: true }
);

chatMessageSchema.plugin(toJSON);

module.exports = mongoose.model("ChatMessage", chatMessageSchema);
