/**
 * Google Gemini (generateContent REST API) for the AI assistant.
 *
 * - The key is read from GEMINI_API_KEY in server/.env and only ever used here, on the server.
 * - Every call has a timeout. Any problem (no key, no internet, wrong key, quota, bad reply)
 *   throws, and the controller falls back to the built-in bot, so users always get an answer.
 * - Gemini answers in JSON: the reply text plus an optional "intent" (find mechanics,
 *   set a reminder, open a page, emergency). Our own server then runs that intent with
 *   our own APIs, so the AI never touches the database directly.
 */
const env = require("../config/env");

const BASE = (process.env.GEMINI_BASE_URL || "https://generativelanguage.googleapis.com/v1beta").replace(/\/$/, "");
// Tried in order until one works (Google renames models now and then). Override with GEMINI_MODEL.
const DEFAULT_MODELS = ["gemini-3.8-flash", "gemini-3.5-flash-lite", "gemini-3.6-flash", "gemini-3.1-flash-lite", "gemini-2.5-flash"];
const TIMEOUT_MS = Number(process.env.GEMINI_TIMEOUT_MS) || 12000;

let workingModel = null; // remembered after the first successful call
let lastError = null;

const key = () => String(process.env.GEMINI_API_KEY || env.geminiApiKey || "").trim();
const isEnabled = () => key().length > 10;

const CATEGORIES = ["battery", "tyres", "engine", "ac", "oil", "car_repair", "electrical", "body", "car_wash", "towing", "other", "all"];
const PAGES = ["/dashboard", "/vehicles", "/documents", "/mechanics", "/bookings", "/reminders", "/sos", "/profile"];

// JSON shape we ask Gemini to answer with (OpenAPI-style schema used by generateContent).
const RESPONSE_SCHEMA = {
    type: "OBJECT",
    properties: {
        reply: { type: "STRING", description: "The answer shown to the user. Markdown **bold** and line breaks allowed. Max ~150 words." },
        intent: { type: "STRING", enum: ["none", "find_mechanics", "set_reminder", "open_page", "emergency"] },
        category: { type: "STRING", enum: CATEGORIES, description: "Service category for find_mechanics." },
        page: { type: "STRING", enum: PAGES, description: "Page for open_page." },
        reminderTitle: { type: "STRING" },
        reminderDate: { type: "STRING", description: "YYYY-MM-DD, in the future." },
        reminderCategory: { type: "STRING", enum: ["Service", "Insurance", "PUC", "RC", "Tyres", "Battery", "Other"] }
    },
    required: ["reply", "intent"]
};

function systemPrompt(profile) {
    return [
        "You are AutoNexus AI, the friendly vehicle assistant inside the AutoNexus app (India).",
        "Help drivers with vehicle problems, maintenance, costs, documents and using the app.",
        "Rules:",
        "- Be short, clear and practical: a one-line answer, then up to 5 bullet points or steps. Use ₹ for money and Indian context (PUC, RC, km).",
        "- Reply in the user's language and style: English, Hindi or Hinglish.",
        "- Use the user's data below when relevant (their vehicle name, dates, bookings). Never invent data that isn't there; say it's not on file and suggest adding it on My Vehicles.",
        "- Costs are rough ranges only; say they vary by model and city, and that garages on Find Mechanics show their own prices.",
        "- SAFETY: for brake failure, smoke/fire, overheating in the red, accidents or being stranded, start with clear safety steps and set intent \"emergency\".",
        "- If the user wants a mechanic/garage/service or the problem needs one, set intent \"find_mechanics\" with the best category (oil = general service).",
        "- If the user asks to be reminded, set intent \"set_reminder\" with reminderTitle, reminderDate (YYYY-MM-DD, after today) and reminderCategory. Don't say it's saved: the user confirms it with a button.",
        "- If the user asks to go somewhere in the app, set intent \"open_page\".",
        "- Only talk about vehicles, driving and this app. Politely steer other topics back.",
        "App pages: Dashboard, My Vehicles, Documents, Find Mechanics, My Bookings, Reminders, Emergency SOS, My Profile.",
        "",
        "USER DATA:",
        profile
    ].join("\n");
}

async function post(model, body) {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), TIMEOUT_MS);
    try {
        const res = await fetch(`${BASE}/models/${encodeURIComponent(model)}:generateContent`, {
            method: "POST",
            headers: { "Content-Type": "application/json", "x-goog-api-key": key() },
            body: JSON.stringify(body),
            signal: controller.signal
        });
        const data = await res.json().catch(() => ({}));
        if (!res.ok) {
            const err = new Error((data.error && data.error.message) || `Gemini HTTP ${res.status}`);
            err.status = res.status;
            throw err;
        }
        return data;
    } catch (err) {
        if (err.name === "AbortError") {
            const e = new Error(`Gemini took longer than ${TIMEOUT_MS / 1000}s`);
            e.status = 408;
            throw e;
        }
        throw err;
    } finally {
        clearTimeout(timer);
    }
}

function readJson(data) {
    const cand = data.candidates && data.candidates[0];
    if (!cand) throw new Error((data.promptFeedback && data.promptFeedback.blockReason) ? `Blocked: ${data.promptFeedback.blockReason}` : "Empty reply from Gemini");
    const text = ((cand.content && cand.content.parts) || []).filter(p => !p.thought && typeof p.text === "string").map(p => p.text).join("").trim();
    if (!text) throw new Error(`No text in Gemini reply (${cand.finishReason || "unknown"})`);
    try {
        return JSON.parse(text);
    } catch {
        const m = text.match(/\{[\s\S]*\}/);
        if (m) return JSON.parse(m[0]);
        return { reply: text, intent: "none" }; // plain text is still a usable answer
    }
}

/**
 * Asks Gemini. Throws on any problem so the caller can fall back.
 * @param {{ profile: string, history: {sender:string,text:string}[], message: string }} input
 * @returns {Promise<{ reply: string, intent: string, category?: string, page?: string, reminderTitle?: string, reminderDate?: string, reminderCategory?: string, model: string }>}
 */
async function askGemini({ profile, history, message }) {
    if (!isEnabled()) throw new Error("GEMINI_API_KEY is not set");
    const contents = [];
    (history || []).slice(-10).forEach(m => {
        const role = m.sender === "user" ? "user" : "model";
        const text = String(m.text || "").slice(0, 2000);
        if (!text) return;
        // Gemini needs user/model turns to alternate; merge repeats.
        if (contents.length && contents[contents.length - 1].role === role) contents[contents.length - 1].parts[0].text += `\n${text}`;
        else contents.push({ role, parts: [{ text }] });
    });
    while (contents.length && contents[0].role !== "user") contents.shift();
    if (contents.length && contents[contents.length - 1].role === "user") contents[contents.length - 1].parts[0].text += `\n${message}`;
    else contents.push({ role: "user", parts: [{ text: message }] });

    const body = {
        systemInstruction: { parts: [{ text: systemPrompt(profile) }] },
        contents,
        generationConfig: { temperature: 0.4, maxOutputTokens: 900, responseMimeType: "application/json", responseSchema: RESPONSE_SCHEMA }
    };

    const models = process.env.GEMINI_MODEL ? [process.env.GEMINI_MODEL] : workingModel ? [workingModel, ...DEFAULT_MODELS.filter(m => m !== workingModel)] : DEFAULT_MODELS;
    let error;
    for (const model of models) {
        try {
            let data;
            try {
                data = await post(model, body);
            } catch (err) {
                // Some models reject the schema option: retry once with plain JSON mode.
                if (err.status === 400 && /schema|response_?schema|responseMimeType/i.test(err.message)) {
                    data = await post(model, { ...body, generationConfig: { temperature: 0.4, maxOutputTokens: 900, responseMimeType: "application/json" } });
                } else throw err;
            }
            const out = readJson(data);
            if (!out || typeof out.reply !== "string" || !out.reply.trim()) throw new Error("Gemini reply had no text");
            workingModel = model;
            lastError = null;
            return { ...out, intent: out.intent || "none", model };
        } catch (err) {
            error = err;
            // Try the next model when this one isn't available or is overloaded (503 "high demand", 500, 404).
            // A bad key (400/401/403 without "model") or a timeout stops straight away: the built-in assistant answers.
            const modelProblem = err.status === 404 || ((err.status === 400 || err.status === 403) && /model/i.test(err.message));
            const busy = err.status === 503 || err.status === 500 || err.status === 502 || (err.status === 429 && /demand|overload|unavailable/i.test(err.message));
            if (!(modelProblem || busy)) break;
            if (busy) await new Promise(r => setTimeout(r, 400)); // tiny pause before the next model
        }
    }
    lastError = { message: error ? error.message : "Unknown error", status: error && error.status, at: new Date().toISOString() };
    throw error || new Error("Gemini failed");
}

function status() {
    return { enabled: isEnabled(), model: workingModel || process.env.GEMINI_MODEL || DEFAULT_MODELS[0], lastError };
}

module.exports = { askGemini, isEnabled, status, CATEGORIES, PAGES };
