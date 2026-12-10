/**
 * Checks that your Gemini key works:   npm run test-ai
 * (reads GEMINI_API_KEY from server/.env and sends one small question)
 */
require("../src/config/env");
const gemini = require("../src/utils/gemini");

(async () => {
    // Let the script end by itself instead of process.exit(), which can trigger a Node assertion on Windows.
    if (!gemini.isEnabled()) {
        console.log("✗ GEMINI_API_KEY is not set in server/.env. The app will use the built-in assistant.");
        process.exitCode = 1;
        return;
    }
    console.log("Asking Gemini a test question...");
    try {
        const out = await gemini.askGemini({
            profile: "Today: test. Vehicle (active): Honda City, Petrol, 30000 km. Battery changed: 01 Jun 2021.",
            history: [],
            message: "My car won't start in the morning. What should I check?"
        }, {
            // The test waits longer than the app does, so we can see how fast each model really is.
            budgetMs: 60000,
            perCallMs: 25000,
            onAttempt: a => console.log(`  ${a.ok ? "✓" : "✗"} ${a.model}: ${a.ok ? "answered" : `${a.message}${a.status ? ` (HTTP ${a.status})` : ""}`} in ${(a.ms / 1000).toFixed(1)}s`)
        });
        console.log(`\n✓ Gemini works (model: ${out.model}, intent: ${out.intent}${out.category ? `, category: ${out.category}` : ""})\n`);
        console.log(out.reply);
    } catch (err) {
        console.log(`✗ Gemini failed: ${err.message}${err.status ? ` (HTTP ${err.status})` : ""}`);
        if (err.status === 400 || err.status === 401 || err.status === 403) console.log("  → Check the key in server/.env (copy it again from aistudio.google.com, no quotes or spaces).");
        if (err.status === 429) console.log("  → Free quota used up for now. Wait a bit; the app keeps working with the built-in assistant.");
        if (err.status === 408) console.log("  → Every model was too slow. Usually Google is busy or your internet is slow; try again in a minute. In the app, the built-in assistant answers after ~15 s.");
        if (err.status === 503 || err.status === 500) console.log("  → Your key is fine. Google's servers are busy right now (every Flash model was tried). Try again in a minute.");
        if (err.status === 404) console.log("  → Model not available. Set GEMINI_MODEL in .env to a model listed in AI Studio (e.g. gemini-3.8-flash).");
        console.log("The app still works: the built-in assistant answers whenever Gemini can't.");
        process.exitCode = 1; // (no process.exit(): it can crash Node on Windows while a connection is closing)
    }
})();
