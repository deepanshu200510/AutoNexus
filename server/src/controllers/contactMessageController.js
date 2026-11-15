const ContactMessage = require("../models/ContactMessage");
const { asyncHandler, pick } = require("../utils/http");

// POST /api/contact-messages  (public - landing page contact form)
exports.create = asyncHandler(async (req, res) => {
    await ContactMessage.create(pick(req.body, ["name", "email", "vehicleModel", "message"]));
    res.status(201).json({ message: "Thank you! Your message has been sent." });
});
