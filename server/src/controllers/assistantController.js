const ChatMessage = require("../models/ChatMessage");
const Vehicle = require("../models/Vehicle");
const { generateReply, WELCOME } = require("../utils/assistant");
const { ApiError, asyncHandler } = require("../utils/http");

// GET /api/assistant/messages
// Returns the saved conversation. An empty conversation gets the welcome
// message (not stored, so two tabs opening at once can't save it twice).
exports.list = asyncHandler(async (req, res) => {
    const messages = await ChatMessage.find({ user: req.user._id }).sort({ createdAt: 1, _id: 1 });
    if (!messages.length) {
        return res.json({ messages: [{ id: "welcome", sender: "ai", text: WELCOME, createdAt: new Date().toISOString() }] });
    }
    res.json({ messages });
});

// POST /api/assistant/messages   body: { text, tzOffset? }
exports.send = asyncHandler(async (req, res) => {
    const text = String(req.body.text || "").trim();
    if (!text) throw new ApiError(400, "Type a message first.");
    if (text.length > 1000) throw new ApiError(400, "Please keep messages under 1000 characters.");

    const tz = Number(req.body.tzOffset);
    const vehicle = (await Vehicle.findOne({ user: req.user._id, active: true }))
        || (await Vehicle.findOne({ user: req.user._id }).sort({ createdAt: 1 }));

    const userMessage = await ChatMessage.create({ user: req.user._id, sender: "user", text });
    const replyText = generateReply(text, { vehicle, tz: Number.isFinite(tz) ? tz : undefined });
    const aiMessage = await ChatMessage.create({ user: req.user._id, sender: "ai", text: replyText });

    res.status(201).json({ messages: [userMessage, aiMessage] });
});

// DELETE /api/assistant/messages   body/query: { reason: "clear" | "new" }
exports.clear = asyncHandler(async (req, res) => {
    await ChatMessage.deleteMany({ user: req.user._id });
    const reason = req.query.reason === "new" ? "new" : "clear";
    const text = reason === "new"
        ? "New conversation started. 🚗\n\nWhat would you like to know about your vehicle?"
        : "Chat cleared. 👋\n\nHow can I help you with your vehicle?";
    const first = await ChatMessage.create({ user: req.user._id, sender: "ai", text });
    res.json({ messages: [first] });
});
