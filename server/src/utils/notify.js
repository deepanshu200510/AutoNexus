/**
 * One place to tell someone something happened:
 *  - an in-app notification (the bell)
 *  - an email too, if they kept "Email updates" switched on
 */
const Notification = require("../models/Notification");
const User = require("../models/User");
const env = require("../config/env");
const { sendMailQuietly, templates } = require("./mailer");

async function notify(userId, { type = "AutoNexus", title, detail = "", link = "", email = false }) {
    if (!userId) return;
    try {
        await Notification.create({ user: userId, type, title, detail, link });
        if (email) {
            const user = await User.findById(userId);
            if (user && user.settings && user.settings.emailUpdates !== false) {
                const button = link ? { label: "Open AutoNexus", url: `${env.clientUrl}${link}` } : null;
                sendMailQuietly({ to: user.email, ...templates.generic(user.name, title, detail, button) });
            }
        }
    } catch (err) {
        console.error("[notify] failed:", err.message);
    }
}

module.exports = { notify };
