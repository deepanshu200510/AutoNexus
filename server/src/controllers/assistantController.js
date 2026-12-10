/**
 * AI assistant. Each message is answered by Gemini when GEMINI_API_KEY is set and working,
 * otherwise (or if Gemini fails, is slow, or the hourly limit is reached) by the built-in
 * assistant. Either way the reply can carry buttons (find mechanics, confirm a reminder,
 * open a page, SOS) and, when we know the user's location, real nearby mechanics.
 */
const ChatMessage = require("../models/ChatMessage");
const env = require("../config/env");
const { generateReply, buildSuggestions, act, WELCOME } = require("../utils/assistant");
const { loadContext, describeForAi } = require("../utils/assistantContext");
const gemini = require("../utils/gemini");
const { findNearbyGarages } = require("./mechanicController");
const { isDateString, todayString } = require("../utils/dates");
const { ApiError, asyncHandler } = require("../utils/http");

const PAGE_LABELS = { "/dashboard": "Open Dashboard", "/vehicles": "Open My Vehicles", "/documents": "Open Documents", "/mechanics": "Open Find Mechanics", "/bookings": "Open My Bookings", "/reminders": "Open Reminders", "/sos": "Open Emergency SOS", "/profile": "Open My Profile" };

// Simple per-user hourly limit for AI calls (protects the free Gemini quota).
const aiCalls = new Map();
function underLimit(userId) {
    const now = Date.now();
    const list = (aiCalls.get(userId) || []).filter(t => now - t < 3600000);
    if (list.length >= env.aiHourlyLimit) {
        aiCalls.set(userId, list);
        return false;
    }
    list.push(now);
    aiCalls.set(userId, list);
    return true;
}

// Turns Gemini's intent into the same buttons the built-in assistant uses.
function actionsFromAi(ai, rules, ctx) {
    const actions = [];
    const vehicleId = ctx.vehicle ? ctx.vehicle.id : undefined;
    if (ai.intent === "emergency" || rules.actions.some(a => a.type === "sos") && ["brake_fail", "fire", "accident"].includes(rules.topic)) actions.push(act.sos());
    if (ai.intent === "find_mechanics") actions.push(act.mechanics(gemini.CATEGORIES.includes(ai.category) ? ai.category : rules.category || "all"));
    if (ai.intent === "set_reminder") {
        const date = isDateString(ai.reminderDate) && ai.reminderDate > todayString(ctx.tz) ? ai.reminderDate : null;
        const title = String(ai.reminderTitle || "").trim().slice(0, 120);
        if (date && title) actions.push(act.reminder({ title, date, category: ai.reminderCategory || "Other", vehicle: vehicleId }, "Confirm reminder"));
        else actions.push(act.page("/reminders", "Open Reminders", "fa-bell"));
    }
    if (ai.intent === "open_page" && PAGE_LABELS[ai.page]) actions.push(act.page(ai.page, PAGE_LABELS[ai.page]));
    // A helpful button from the built-in assistant when the AI didn't choose one (e.g. "Find battery mechanics").
    if (ai.intent === "none" && rules.category) {
        const m = rules.actions.find(a => a.type === "mechanics");
        if (m) actions.push(m);
    }
    return actions.slice(0, 3);
}

function readLocation(body) {
    const lat = Number(body.lat);
    const lng = Number(body.lng);
    return Number.isFinite(lat) && Number.isFinite(lng) && Math.abs(lat) <= 90 && Math.abs(lng) <= 180 ? { lat, lng } : null;
}

// Small cards for the chat (the full garage is kept so the app can open its booking form).
async function mechanicCards(userId, loc, category, vehicleType) {
    let { garages } = await findNearbyGarages({ userId, lat: loc.lat, lng: loc.lng, radiusKm: 15, category: category === "all" ? undefined : category, vehicleType });
    let widened = false;
    if (!garages.length && category && category !== "all") {
        ({ garages } = await findNearbyGarages({ userId, lat: loc.lat, lng: loc.lng, radiusKm: 15, vehicleType }));
        widened = true;
    }
    return { cards: garages.slice(0, 3), widened };
}

// GET /api/assistant/messages  - conversation + quick-question chips + whether the AI is on
exports.list = asyncHandler(async (req, res) => {
    const tz = Number(req.query.tz);
    const [messages, ctx] = await Promise.all([
        ChatMessage.find({ user: req.user._id }).sort({ createdAt: 1, _id: 1 }),
        loadContext(req.user, Number.isFinite(tz) ? tz : undefined)
    ]);
    const list = messages.length ? messages : [{ id: "welcome", sender: "ai", text: WELCOME, source: "rules", actions: [], cards: [], createdAt: new Date().toISOString() }];
    const ai = gemini.status();
    res.json({ messages: list, suggestions: buildSuggestions(ctx), ai: { enabled: ai.enabled, model: ai.enabled ? ai.model : null } });
});

// POST /api/assistant/messages   body: { text, tzOffset?, lat?, lng? }
exports.send = asyncHandler(async (req, res) => {
    const text = String(req.body.text || "").trim();
    if (!text) throw new ApiError(400, "Type a message first.");
    if (text.length > 1000) throw new ApiError(400, "Please keep messages under 1000 characters.");
    const tz = Number.isFinite(Number(req.body.tzOffset)) ? Number(req.body.tzOffset) : undefined;
    const loc = readLocation(req.body);

    const [ctx, recent] = await Promise.all([
        loadContext(req.user, tz),
        ChatMessage.find({ user: req.user._id }).sort({ createdAt: -1, _id: -1 }).limit(10)
    ]);
    const history = recent.reverse();
    const lastAi = [...history].reverse().find(m => m.sender === "ai");
    ctx.lastTopic = lastAi ? lastAi.topic : null;
    ctx.lastCategory = lastAi ? lastAi.category : null;

    const userMessage = await ChatMessage.create({ user: req.user._id, sender: "user", text });

    // 1. The built-in assistant always runs (instant): it's the backup and it spots emergencies.
    const rules = generateReply(text, ctx);
    let reply = { text: rules.text, actions: rules.actions, source: "rules", topic: rules.topic, category: rules.category };

    // 2. Gemini, if configured and under the hourly limit.
    let notice = null;
    if (gemini.isEnabled()) {
        if (underLimit(String(req.user._id))) {
            try {
                const ai = await gemini.askGemini({ profile: describeForAi(ctx), history, message: text });
                const category = gemini.CATEGORIES.includes(ai.category) && ai.category !== "all" ? ai.category : rules.category;
                reply = { text: ai.reply.trim().slice(0, 4000), actions: actionsFromAi(ai, rules, ctx), source: "ai", topic: rules.topic, category };
            } catch (err) {
                console.warn(`[ai] Gemini failed, built-in assistant answered: ${err.message}`);
                notice = "fallback";
            }
        } else notice = "limit";
    }

    // 3. Real mechanics near the user when a reply suggests finding one.
    let cards = [];
    const mech = reply.actions.find(a => a.type === "mechanics");
    if (mech && loc) {
        const found = await mechanicCards(req.user._id, loc, mech.category, rules.vehicleType);
        cards = found.cards;
        if (found.widened && cards.length) reply.text += `\n\nNo ${mech.category.replace("_", " ")} specialists close by, so here are the nearest mechanics.`;
        if (!cards.length) reply.text += "\n\nI couldn't find mechanics within 15 km of you right now. Try **Find Mechanics** to search another area.";
    }

    const aiMessage = await ChatMessage.create({
        user: req.user._id, sender: "ai", text: reply.text, source: reply.source,
        topic: reply.topic || "", category: reply.category || "", actions: reply.actions, cards
    });
    res.status(201).json({ messages: [userMessage, aiMessage], suggestions: buildSuggestions(ctx), notice });
});

// DELETE /api/assistant/messages?reason=clear|new
exports.clear = asyncHandler(async (req, res) => {
    await ChatMessage.deleteMany({ user: req.user._id });
    const reason = req.query.reason === "new" ? "new" : "clear";
    const text = reason === "new"
        ? "New conversation started. 🚗\n\nWhat would you like to know about your vehicle?"
        : "Chat cleared. 👋\n\nHow can I help you with your vehicle?";
    const first = await ChatMessage.create({ user: req.user._id, sender: "ai", text, source: "rules" });
    res.json({ messages: [first] });
});
