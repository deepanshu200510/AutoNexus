/**
 * Checks that your Gemini key works:   npm run test-ai
 * (reads GEMINI_API_KEY from server/.env and sends one small question)
 */
require("../src/config/env");
const gemini = require("../src/utils/gemini");

(async () => {
    if (!gemini.isEnabled()) {
        console.log("✗ GEMINI_API_KEY is not set in server/.env. The app will use the built-in assistant.");
        process.exit(1);
    }
    console.log("Asking Gemini a test question...");
    try {
        const out = await gemini.askGemini({
            profile: "Today: test. Vehicle (active): Honda City, Petrol, 30000 km. Battery changed: 01 Jun 2021.",
            history: [],
            message: "My car won't start in the morning. What should I check?"
        });
        console.log(`✓ Gemini works (model: ${out.model}, intent: ${out.intent}${out.category ? `, category: ${out.category}` : ""})\n`);
        console.log(out.reply);
        process.exit(0);
    } catch (err) {
        console.log(`✗ Gemini failed: ${err.message}${err.status ? ` (HTTP ${err.status})` : ""}`);
        if (err.status === 400 || err.status === 401 || err.status === 403) console.log("  → Check the key in server/.env (copy it again from aistudio.google.com, no quotes or spaces).");
        if (err.status === 429) console.log("  → Free quota used up for now. Wait a bit; the app keeps working with the built-in assistant.");
        if (err.status === 404) console.log("  → Model not available. Set GEMINI_MODEL in .env to a model listed in AI Studio (e.g. gemini-3.8-flash).");
        console.log("The app still works: the built-in assistant answers whenever Gemini can't.");
        process.exit(1);
    }
})();
