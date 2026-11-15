const Notification = require("../models/Notification");
const Reminder = require("../models/Reminder");
const Document = require("../models/Document");
const { ApiError, asyncHandler } = require("../utils/http");
const { daysUntil, todayString } = require("../utils/dates");

/**
 * Builds the notification list shown by the bell on every page:
 *  - reminders due within 7 days (or overdue)
 *  - documents expiring within 30 days (or expired)
 *  - stored notifications that haven't been read (e.g. SOS)
 */
async function buildNotifications(userId, tz) {
    const [reminders, documents, stored] = await Promise.all([
        Reminder.find({ user: userId, completed: false }),
        Document.find({ user: userId, expiry: { $nin: ["", null] } }),
        Notification.find({ user: userId, read: false }).sort({ createdAt: -1 }).limit(50)
    ]);

    const items = [];

    reminders.forEach(r => {
        const days = daysUntil(r.date, tz);
        if (days === null || days > 7) return;
        items.push({
            key: `reminder-${r.id}`,
            type: "Reminder",
            title: r.title || "Reminder",
            detail: days < 0 ? `${Math.abs(days)} day(s) overdue` : days === 0 ? "Due today" : `Due in ${days} day(s)`,
            date: r.date,
            link: "/reminders"
        });
    });

    documents.forEach(d => {
        const days = daysUntil(d.expiry, tz);
        if (days === null || days > 30) return;
        items.push({
            key: `document-${d.id}`,
            type: "Document",
            title: d.name || "Document",
            detail: days < 0 ? "Expired" : days === 0 ? "Expires today" : `Expires in ${days} day(s)`,
            date: d.expiry,
            link: "/documents"
        });
    });

    stored.forEach(n => {
        items.push({
            key: `stored-${n.id}`,
            id: n.id,
            type: n.type || "AutoNexus",
            title: n.title,
            detail: n.detail || "Action may require your attention.",
            date: n.createdAt.toISOString().slice(0, 10),
            createdAt: n.createdAt,
            link: n.link || undefined,
            dismissible: true
        });
    });

    // Newest stored notifications first, then due items by date.
    return items.sort((a, b) => {
        if (a.dismissible && b.dismissible) return new Date(b.createdAt) - new Date(a.createdAt);
        if (a.dismissible !== b.dismissible) return a.dismissible ? -1 : 1;
        return String(a.date).localeCompare(String(b.date));
    });
}

// GET /api/notifications?tz=-330
exports.list = asyncHandler(async (req, res) => {
    const tz = Number(req.query.tz);
    const notifications = await buildNotifications(req.user._id, Number.isFinite(tz) ? tz : undefined);
    res.json({ notifications, today: todayString(Number.isFinite(tz) ? tz : undefined) });
});

// PATCH /api/notifications/:id/read
exports.markRead = asyncHandler(async (req, res) => {
    const result = await Notification.updateOne({ _id: req.params.id, user: req.user._id }, { $set: { read: true } });
    if (!result.matchedCount) throw new ApiError(404, "Notification not found.");
    res.json({ message: "Dismissed." });
});

// PATCH /api/notifications/read-all
exports.markAllRead = asyncHandler(async (req, res) => {
    await Notification.updateMany({ user: req.user._id, read: false }, { $set: { read: true } });
    res.json({ message: "All notifications dismissed." });
});

exports.buildNotifications = buildNotifications;
