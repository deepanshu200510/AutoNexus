/**
 * AutoNexus AI - rule-based vehicle assistant (moved from the browser to the
 * server). It answers questions about the user's ACTIVE vehicle using the
 * data stored in MongoDB, and gives general troubleshooting guidance.
 *
 * To plug in a real LLM later, replace `generateReply` with an API call and
 * pass it the same `context` (active vehicle + health) as a system prompt.
 *
 * Fixes compared with the old browser version:
 *  - Keywords are matched as whole words. Before, "hi" matched inside
 *    "vehicle", "this" and "which", so many questions got "Hello! 👋" back,
 *    and "rc" matched inside "source", "search", etc.
 *  - Service / battery intervals now match the ones used by the health
 *    score (12 months or 12,000 km; battery ~5 years). They disagreed before.
 */
const { HEALTH_INTERVALS, computeVehicleHealth } = require("./health");
const { daysUntil, daysSince, addDays, formatDate } = require("./dates");

function escapeRegex(text) {
    return text.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

// True if `q` contains any of the words/phrases as whole words.
function has(q, ...terms) {
    return terms.some(term => new RegExp(`(^|[^a-z0-9])${escapeRegex(term)}([^a-z0-9]|$)`, "i").test(q));
}

// True if `q` contains any of the fragments anywhere (for word stems like "expir").
function hasStem(q, ...stems) {
    return stems.some(stem => q.includes(stem));
}

function vehicleTitle(v) {
    return `${v.name}${v.number ? ` (${v.number})` : ""}`;
}

function noVehicleReply() {
    return "You don't have a vehicle added yet. 🚗\n\n" +
        "Add one on the **My Vehicles** page — once it's there I can answer " +
        "questions about its service history, insurance, tyres, brakes and battery.";
}

function nextServiceEstimate(vehicle) {
    const dueByDate = vehicle.lastServiceDate ? addDays(vehicle.lastServiceDate, HEALTH_INTERVALS.engineDays) : null;
    const hasKm = vehicle.lastServiceMileage !== null && vehicle.lastServiceMileage !== undefined
        && vehicle.mileage !== null && vehicle.mileage !== undefined;
    const kmRemaining = hasKm
        ? HEALTH_INTERVALS.engineKm - (Number(vehicle.mileage) - Number(vehicle.lastServiceMileage))
        : null;
    return { dueByDate, kmRemaining };
}

function vehicleSummary(vehicle, tz) {
    const h = computeVehicleHealth(vehicle, tz);
    const { dueByDate, kmRemaining } = nextServiceEstimate(vehicle);
    const lines = [
        `**${vehicle.name}** (${vehicle.number || "no registration on file"})\n`,
        `• Fuel: ${vehicle.fuel || "--"}`,
        `• Mileage: ${Number(vehicle.mileage || 0).toLocaleString("en-IN")} km`
    ];

    if (vehicle.insurance) {
        const days = daysUntil(vehicle.insurance, tz);
        lines.push(`• Insurance: ${formatDate(vehicle.insurance)} ${days < 0 ? `(**expired ${Math.abs(days)} day(s) ago**)` : days <= 30 ? `(**renew in ${days} day(s)**)` : `(valid ${days} more days)`}`);
    } else {
        lines.push("• Insurance: not on file");
    }

    if (dueByDate || kmRemaining !== null) {
        const parts = [];
        if (dueByDate) {
            const d = daysUntil(dueByDate, tz);
            parts.push(d < 0 ? `overdue by ${Math.abs(d)} day(s)` : `due around ${formatDate(dueByDate)}`);
        }
        if (kmRemaining !== null) {
            parts.push(kmRemaining <= 0 ? `overdue by ${Math.abs(kmRemaining).toLocaleString("en-IN")} km` : `or in ~${kmRemaining.toLocaleString("en-IN")} km`);
        }
        lines.push(`• Next service: ${parts.join(", ")}`);
    } else {
        lines.push("• Next service: add a last-service date to estimate it");
    }

    lines.push(`• Health score: **${h.overall}%** (engine ${h.engine}%, battery ${h.battery}%, tyres ${h.tyre}%, brakes ${h.brake}%)`);
    lines.push("\nAsk me about any of these in more detail.");
    return lines.join("\n");
}

function tryVehicleDataAnswer(q, vehicle, tz) {
    const wantsOwnVehicle = has(q, "my vehicle", "my car", "my bike", "this vehicle", "this car");

    // Full summary ("give me a summary of my vehicle", "tell me about my car")
    if (wantsOwnVehicle && (has(q, "summary", "details", "overview") || q.includes("tell me about") || has(q, "check my vehicle", "check my car"))) {
        return vehicle ? vehicleSummary(vehicle, tz) : noVehicleReply();
    }

    // Next service / service due
    if (has(q, "service", "servicing") && has(q, "next", "due", "when", "overdue")) {
        if (!vehicle) return noVehicleReply();
        const { dueByDate, kmRemaining } = nextServiceEstimate(vehicle);
        const lines = [`**Service status for ${vehicleTitle(vehicle)}:**\n`];

        lines.push(vehicle.lastServiceDate
            ? `• Last service: ${formatDate(vehicle.lastServiceDate)}`
            : "• No last-service date on file yet — add one on the My Vehicles page for an accurate estimate.");

        if (dueByDate) {
            const daysLeft = daysUntil(dueByDate, tz);
            lines.push(daysLeft < 0
                ? `• Time-based service window: **overdue by ${Math.abs(daysLeft)} day(s)** (~every 12 months).`
                : `• Time-based next service: due around **${formatDate(dueByDate)}** (in ${daysLeft} day(s)).`);
        }
        if (kmRemaining !== null) {
            lines.push(kmRemaining <= 0
                ? `• Distance-based service window: **overdue by ${Math.abs(kmRemaining).toLocaleString("en-IN")} km** (~every ${HEALTH_INTERVALS.engineKm.toLocaleString("en-IN")} km).`
                : `• Distance-based next service: due in about **${kmRemaining.toLocaleString("en-IN")} km**.`);
        }
        lines.push("\nWhichever limit comes first is usually the right one to follow. You can log the actual service on the **My Vehicles** page once it's done.");
        return lines.join("\n");
    }

    // Insurance expiry
    if (has(q, "insurance") && (has(q, "due", "renew", "when", "valid") || hasStem(q, "expir") || wantsOwnVehicle)) {
        if (!vehicle) return noVehicleReply();
        if (!vehicle.insurance) return `I don't have an insurance expiry date on file for **${vehicle.name}**. Add one on the My Vehicles page.`;
        const days = daysUntil(vehicle.insurance, tz);
        return `**${vehicle.name}'s insurance:**\n\n` +
            `Expiry date: ${formatDate(vehicle.insurance)}\n` +
            (days < 0
                ? `⚠️ This **expired ${Math.abs(days)} day(s) ago**. Renew it as soon as possible — driving with expired insurance is a legal risk.`
                : days <= 30
                    ? `⏰ Renewal is coming up in **${days} day(s)**. Worth renewing soon to avoid a lapse.`
                    : `✅ Valid for another **${days} day(s)**.`);
    }

    // Tyres / brakes / battery: "when were they last changed?"
    const parts = [
        { terms: ["tyre", "tyres", "tire", "tires"], field: "tyresChangedDate", label: "tyres", verb: "were", interval: "~3 years / 40,000 km", warnYears: 2.5 },
        { terms: ["brake", "brakes"], field: "brakesChangedDate", label: "brakes", verb: "were", interval: "~2 years", warnYears: 1.7 },
        { terms: ["battery"], field: "batteryChangedDate", label: "battery", verb: "was", interval: "~5 years", warnYears: 4 }
    ];
    const isTroubleshooting = has(q, "dead", "flat", "puncture", "punctured", "not start", "wont start", "won't start", "grinding", "squeal", "squealing", "soft pedal");
    for (const part of parts) {
        const asksHistory = has(q, "when", "last", "changed", "replaced", "age", "old", "how old") || wantsOwnVehicle;
        if (has(q, ...part.terms) && asksHistory && !isTroubleshooting) {
            if (!vehicle) return noVehicleReply();
            const date = vehicle[part.field];
            if (!date) {
                return `I don't have a "${part.label} last changed" date on file for **${vehicle.name}**. Add one on the My Vehicles page and I'll be able to tell you how old they are and when to expect the next change.`;
            }
            const years = (daysSince(date, tz) / 365).toFixed(1);
            return `**${vehicle.name}'s ${part.label}** ${part.verb} last changed on ${formatDate(date)} — about **${years} year(s) ago**.\n\n` +
                `Typical replacement interval: ${part.interval}. ` +
                (Number(years) >= part.warnYears
                    ? "That's getting up there — worth having a mechanic take a look."
                    : "Still comfortably within the usual range.");
        }
    }

    // Overall health
    if (has(q, "health", "condition") && (has(q, "vehicle", "car", "bike", "score") || wantsOwnVehicle || q.trim() === "health")) {
        if (!vehicle) return noVehicleReply();
        const h = computeVehicleHealth(vehicle, tz);
        return `**${vehicle.name}'s health score: ${h.overall}%**\n\n` +
            `🔧 Engine: ${h.engine}%\n🔋 Battery: ${h.battery}%\n🛞 Tyres: ${h.tyre}%\n🛑 Brakes: ${h.brake}%\n\n` +
            (h.overall >= 75
                ? "Overall this looks healthy — keep up with routine checks."
                : h.overall >= 50
                    ? "A few areas could use attention soon — check the breakdown above."
                    : "Several areas are due for attention — I'd recommend booking a service soon.") +
            "\n\nYou can update service, tyre, brake and battery dates any time on the **My Vehicles** page.";
    }

    // "Which car do I have?" / "what is my vehicle?"
    if ((wantsOwnVehicle && has(q, "what", "which")) || (has(q, "which car", "what car", "which vehicle", "what vehicle", "which bike") && has(q, "i have", "do i have", "i own", "do i own", "i drive"))) {
        return vehicle ? vehicleSummary(vehicle, tz) : noVehicleReply();
    }

    return null;
}

// Ordered list of [test, reply] for general questions.
const GENERAL_RULES = [
    [q => has(q, "not start", "won't start", "wont start", "not starting", "starting problem", "doesn't start", "does not start"),
        "**If your car is not starting**, check these first:\n\n" +
        "1. 🔋 Check whether the battery is weak — dim lights or clicking sounds can indicate a battery problem.\n" +
        "2. 🔑 Make sure the key/immobilizer is recognised.\n" +
        "3. ⛽ Check that there is enough fuel.\n" +
        "4. ⚙️ If the starter turns but the engine does not start, the issue may need professional diagnosis.\n\n" +
        "If you are stranded, you can use the **Emergency SOS** page for roadside assistance."],
    [q => has(q, "jump start", "jumpstart", "jump-start", "push start"),
        "**How to jump-start a car safely:**\n\n" +
        "1. Park the donor car close but not touching, both engines off.\n" +
        "2. Connect **red (+)** to the dead battery's positive terminal, then the donor's positive.\n" +
        "3. Connect **black (–)** to the donor's negative terminal, then to an unpainted metal surface on the dead car (not the battery) — this avoids sparks near the battery.\n" +
        "4. Start the donor car, let it run a minute, then try starting the dead car.\n" +
        "5. Once started, remove cables in reverse order and let it run/drive for 15+ minutes to recharge.\n\n" +
        "If it won't hold a charge after this, the battery likely needs replacing."],
    [q => has(q, "battery"),
        "**Battery issue checklist:**\n\n" +
        "• Check headlights and interior lights.\n" +
        "• Listen for clicking when starting.\n" +
        "• Check battery terminals for visible corrosion.\n" +
        "• If the battery is completely dead, roadside jump-start assistance may help.\n\n" +
        "Avoid repeated starting attempts if the battery is severely discharged."],
    [q => has(q, "tyre", "tyres", "tire", "tires", "puncture", "punctured", "flat"),
        "**For a flat or punctured tyre:**\n\n" +
        "1. Move to a safe location if possible.\n" +
        "2. Turn on hazard lights.\n" +
        "3. Do not drive far on a completely flat tyre.\n" +
        "4. Use a spare wheel/repair kit if you know how to use it safely.\n" +
        "5. Otherwise request roadside tyre assistance from AutoNexus."],
    [q => has(q, "mileage", "fuel efficiency", "fuel economy", "petrol", "diesel"),
        "**Ways to improve mileage:**\n\n" +
        "• Maintain correct tyre pressure.\n" +
        "• Avoid unnecessary hard acceleration and braking.\n" +
        "• Keep up with scheduled engine and air-filter maintenance.\n" +
        "• Avoid carrying unnecessary weight.\n" +
        "• Use the recommended engine oil and fuel grade.\n\n" +
        "If mileage has suddenly dropped, it is worth checking tyre pressure, brakes, filters and engine-related issues."],
    [q => has(q, "road trip", "long drive", "highway", "before trip", "long journey"),
        "**Pre-road-trip checklist:**\n\n" +
        "✅ Tyre pressure and spare wheel\n✅ Engine oil and coolant levels\n✅ Brake feel and pads\n" +
        "✅ Battery terminals and charge\n✅ Wipers and washer fluid\n✅ Lights — headlights, indicators, brake lights\n" +
        "✅ Documents — RC, insurance, PUC (check the **Documents** page)\n\n" +
        "Want me to check any of these against your saved vehicle data — like insurance expiry or last service date?"],
    [q => has(q, "service", "servicing", "maintenance", "maintain", "checklist", "maintenance plan"),
        "**A basic maintenance plan includes:**\n\n" +
        "🔧 Regular engine oil and filter service\n🛞 Tyre pressure and tread inspection\n🔋 Battery health checks\n" +
        "🛑 Brake inspection\n💨 Air filter and AC checks\n📄 Insurance and PUC renewal tracking\n\n" +
        "You can use the **Reminders** page to schedule these tasks."],
    [q => has(q, "cost", "costs", "price", "expensive", "estimate", "quote"),
        "**Repair cost depends on the exact problem, vehicle and parts required.**\n\n" +
        "For a rough estimate, tell me:\n• Vehicle model and year\n• The problem/symptoms\n• Whether the vehicle is still driveable\n\n" +
        "For an actual quote, a mechanic should inspect the vehicle."],
    [q => has(q, "brake", "brakes", "braking"),
        "**Brake warning signs:**\n\n" +
        "• Grinding or loud squealing\n• Vehicle pulling to one side while braking\n• Vibrations through the steering wheel\n" +
        "• Soft or unusually low brake pedal\n• Brake warning light\n\n" +
        "If braking performance is significantly reduced, avoid driving and request professional assistance."],
    [q => has(q, "warning light", "dashboard light", "check engine", "indicator light", "light on dashboard"),
        "**Common dashboard warning lights:**\n\n" +
        "🔴 **Red lights** (oil, brake, temperature) — stop as soon as safely possible.\n" +
        "🟡 **Yellow/orange lights** (check engine, ABS, TPMS) — get it checked soon, usually still driveable short-term.\n" +
        "🔵 **Blue/green lights** — informational (high beam, indicators, etc.), no issue.\n\n" +
        "If you tell me which light (e.g. \"check engine\", \"oil\", \"battery\", \"ABS\"), I can explain what it usually means."],
    [q => has(q, "engine", "overheat", "overheating", "overheats"),
        "**If the engine is overheating:**\n\n" +
        "1. Stop somewhere safe and switch off the engine.\n2. Do not open a hot coolant/radiator cap.\n3. Let the engine cool down.\n" +
        "4. Check for obvious coolant leaks once it is safe.\n5. If overheating continues, have the vehicle inspected rather than continuing to drive."],
    [q => has(q, "mechanic", "mechanics", "garage", "repair shop", "workshop"),
        "I can help you find a mechanic. 🔧\n\n" +
        "Open the **Mechanics** page to see nearby mechanics, ratings, services, distance and booking options.\n\n" +
        "You can also tell me the problem, such as **battery**, **tyre**, **AC**, or **engine**, and I'll suggest what type of service you need."],
    [q => has(q, "reminder", "reminders", "renewal", "insurance", "puc"),
        "You can manage your vehicle reminders from the **Reminders** page. 🔔\n\n" +
        "You can create reminders for service, insurance, PUC, RC, tyres, battery and other maintenance tasks."],
    [q => has(q, "document", "documents", "rc", "registration certificate", "licence", "license"),
        "Your vehicle documents are managed in the **Documents** section. 📁\n\n" +
        "You can keep track of important vehicle documents and their expiry dates there."],
    [q => has(q, "emergency", "sos", "stranded", "breakdown", "broke down"),
        "If you're stranded because of a vehicle problem, open **Emergency SOS**. 🚨\n\n" +
        "You can request roadside assistance, share your location and access emergency contacts."],
    [q => has(q, "ac", "a/c", "air conditioning", "air conditioner", "not cooling", "cooling not"),
        "**If the AC isn't cooling well:**\n\n" +
        "1. ❄️ Check the cabin air filter — a clogged filter is the most common cause.\n" +
        "2. 🌡️ Low refrigerant (gas) is common if cooling has gradually weakened over months.\n" +
        "3. 🌀 Listen for the AC compressor engaging (a faint click/hum when AC turns on).\n" +
        "4. 🍃 Make sure the condenser (front of the radiator) isn't blocked by dirt or debris.\n\n" +
        "Refrigerant top-ups and compressor issues need a mechanic — it's not usually a DIY fix."],
    [q => has(q, "noise", "noises", "rattle", "rattling", "squeak", "squeaking", "clunk", "clunking", "knocking"),
        "**Unusual noises are worth investigating early.** A few common patterns:\n\n" +
        "• **Squealing at startup** — often a loose or worn belt.\n" +
        "• **Rattling over bumps** — usually a loose heat shield, exhaust mount, or suspension part.\n" +
        "• **Clunking when braking/turning** — often worn suspension bushes or links.\n" +
        "• **Grinding while braking** — worn brake pads, needs attention soon.\n\n" +
        "If you can describe when it happens (braking, turning, over bumps, at idle), I can narrow it down further."],
    [q => has(q, "pulling", "pulls to", "steering", "alignment"),
        "**If the car pulls to one side or the steering feels off:**\n\n" +
        "1. 🛞 Check tyre pressure on all four tyres — uneven pressure is a very common cause.\n" +
        "2. 📐 Wheel alignment may be off, especially after hitting a pothole or curb.\n" +
        "3. 🔧 Uneven tyre wear or a suspension issue can also cause pulling.\n" +
        "4. 🛑 If it only happens while braking, it could be a sticking brake caliper.\n\n" +
        "A wheel alignment and balancing check at a garage usually resolves this."],
    [q => has(q, "clutch", "gear", "gears", "gearbox", "transmission"),
        "**Clutch/gearbox warning signs:**\n\n" +
        "• Clutch pedal feels spongy, too high, or too low.\n• Gears are hard to engage or grinding when shifting.\n" +
        "• A burning smell after driving in traffic (clutch slipping).\n• Gear slipping out on its own while driving.\n\n" +
        "Any of these are worth getting inspected soon — clutch/gearbox repairs are best caught early."],
    [q => has(q, "wiper", "wipers", "visibility", "windshield", "fog", "rain", "monsoon"),
        "**Wet-weather / low-visibility driving tips:**\n\n" +
        "• Replace wiper blades if they streak or skip — every 6–12 months typically.\n" +
        "• Top up windshield washer fluid before long trips.\n" +
        "• Check tyre tread depth — worn tyres lose grip fast on wet roads.\n" +
        "• Use fog lights (not high beams) in heavy fog or rain.\n" +
        "• Avoid driving through waterlogged roads if the depth is unclear — it can damage the engine."],
    [q => has(q, "smoke", "smoking", "exhaust"),
        "**Exhaust smoke colour usually tells you what's wrong:**\n\n" +
        "⚪ **White smoke** (thick, persistent) — coolant may be burning; possible head gasket issue.\n" +
        "🔵 **Blue smoke** — engine oil is burning, often worn piston rings or valve seals.\n" +
        "⚫ **Black smoke** — running rich (too much fuel), often an air filter or injector issue.\n\n" +
        "A little white vapour on a cold morning is normal condensation — persistent smoke of any colour is worth a mechanic's opinion."],
    [q => has(q, "diagnose", "diagnosis", "problem", "issue", "symptom", "symptoms"),
        "**Let's narrow it down.** 🩺 Tell me what you're noticing, for example:\n\n" +
        "• **Starting** — won't start, clicking, slow crank\n" +
        "• **Sounds** — squealing, grinding, rattling, knocking\n" +
        "• **Warning lights** — which light is on\n" +
        "• **Driving feel** — pulling to one side, vibration, soft brakes\n" +
        "• **Temperature / AC** — overheating, AC not cooling\n" +
        "• **Smoke** — white, blue or black\n\n" +
        "Describe it in your own words (e.g. \"grinding noise when I brake\") and I'll suggest likely causes and next steps."],
    [q => has(q, "what can you do", "help me", "help", "who are you", "what are you"),
        "**I'm AutoNexus AI** — here's what I can help with:\n\n" +
        "🩺 **Troubleshooting** — starting issues, brakes, AC, noises, warning lights, smoke, steering\n" +
        "🚗 **Your vehicle** — ask \"when's my next service?\", \"is my insurance due?\", \"how old are my tyres?\", or \"what's my vehicle health?\" and I'll check your actual saved data\n" +
        "🛠️ **Maintenance planning** — service checklists, mileage tips, pre-trip checklists\n" +
        "💰 **Rough cost guidance** — tell me the problem and vehicle for a ballpark idea\n" +
        "📍 **Finding help** — mechanics, roadside assistance, documents, reminders\n\n" +
        "Just ask naturally — no need for exact keywords."],
    [q => has(q, "thank", "thanks", "thank you", "thx"),
        "You're welcome! 🚗✨\n\nLet me know if you need help with your vehicle."],
    [q => has(q, "bye", "goodbye", "see you"),
        "Take care and drive safe! 🚗 Come back anytime you have a vehicle question."],
    // Greetings last, so "hi, my battery is dead" gets the battery answer.
    [q => has(q, "hello", "hi", "hey", "hii", "namaste", "good morning", "good evening"),
        "Hello! 👋\n\nWhat can I help you with today — a vehicle problem, maintenance, mileage, repair cost, or finding a mechanic?"]
];

const FALLBACK =
    "I can help with **troubleshooting, maintenance, mileage, repair-cost guidance, mechanics, documents, reminders and roadside assistance** — and I can check your own vehicle's saved data too.\n\n" +
    "Try asking something like:\n" +
    "• When is my next service due?\n• Is my insurance about to expire?\n• What's my vehicle's health score?\n" +
    "• Why is my car not starting?\n• My AC isn't cooling — what should I check?\n• What should I check before a long road trip?";

/**
 * @param {string} input  the user's message
 * @param {{vehicle?: object|null, tz?: number}} context
 */
function generateReply(input, context = {}) {
    const q = String(input || "").toLowerCase().replace(/\s+/g, " ").trim();
    const vehicle = context.vehicle || null;

    const vehicleAnswer = tryVehicleDataAnswer(q, vehicle, context.tz);
    if (vehicleAnswer) return vehicleAnswer;

    const rule = GENERAL_RULES.find(([test]) => test(q));
    return rule ? rule[1] : FALLBACK;
}

const WELCOME =
    "Hi! I'm **AutoNexus AI**, your vehicle assistant. 🚗\n\n" +
    "I can help with troubleshooting, maintenance, mileage, repair costs and finding mechanics — " +
    "and I can also look up **your own vehicle's saved data**. Try asking \"when's my next service?\" or \"what's my vehicle health?\"";

module.exports = { generateReply, WELCOME };
