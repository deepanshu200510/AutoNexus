/**
 * AutoNexus AI - the built-in (rule-based) assistant.
 *
 * It works with no API key and is also the automatic backup when the Gemini
 * AI is off, slow or out of quota (see utils/gemini.js and assistantController).
 *
 * How it understands a message:
 *  1. normalize()  - lowercases, fixes common typos ("battry") and turns
 *                    Hinglish phrases ("start nahi ho rahi") into English.
 *  2. score topics - every topic has weighted keywords; the best total wins,
 *                    so "weird sound when I brake" goes to brakes, not "noise".
 *  3. context      - answers use the user's own data (all vehicles, bookings,
 *                    reminders, documents) and remember the previous topic,
 *                    so "and how much will that cost?" makes sense.
 *  4. actions      - replies can carry buttons: find a mechanic, set a
 *                    reminder (with confirmation), open a page, open SOS.
 */
const { HEALTH_INTERVALS, computeVehicleHealth } = require("./health");
const { daysUntil, daysSince, addDays, formatDate, todayString } = require("./dates");

/* =====================================================================
 * 1. Normalising: typos + Hinglish -> plain English keywords
 * ===================================================================== */

// Multi-word / Hinglish phrases first (order matters: longer phrases first).
const PHRASES = [
    [/\b(start|chalu|on)\s*(hi\s*)?(nahi|nahin|nhi|nai|na)\s*(ho|hoti|hota|ho\s*rahi|ho\s*raha|horahi|horaha|hui|hua)?\b/g, " not start "],
    [/\bself\s*(nahi|nhi|not)\s*(lag|chal|work)\w*/g, " not start "],
    [/\bkick\s*(nahi|nhi)\s*\w*/g, " not start "],
    [/\bbrake\s*(nahi|nhi|na)\s*(lag|lagg|lg)\w*/g, " brake fail "],
    [/\bbrakes?\s*(are\s*|is\s*|have\s*)?(not|nt|nahi|nhi|stopped)\s*(working|work|chal\w*|kaam\s*kar\w*)\b/g, " brake fail "],
    [/\bbrakes?\s*(failed|fail|gone|gaye|gayi)\b/g, " brake fail "],
    [/\bno\s*brakes?\b/g, " brake fail "],
    [/\b(thanda|thandi|cooling)\s*(nahi|nhi|not)\s*\w*/g, " ac not cooling "],
    [/\b(light|lite|batti)\s*(jal|aa|on)\s*(rahi|raha|gayi|gaya|hai)\b/g, " warning light "],
    [/\b(awaaz|awaz|aawaz|avaaz|awaj|aavaj|aawaj|sound)\s*(aa|ati|aati|kar)\s*\w*/g, " noise "],
    [/\b(garam|garm|gram)\s*(ho|ho\s*rahi|ho\s*raha|hoti|hota)?\b/g, " overheat "],
    [/\b(dhuan|dhuaan|dhua|dhuwa|dhooan)\b/g, " smoke "],
    [/\b(pankchar|panchar|puncher|punchar|punctured)\b/g, " puncture "],
    [/\b(hawa|hava)\s*(kam|nikal|nahi|nhi)\w*/g, " tyre pressure low "],
    [/\b(kitna|kitne|kitni)\s*(kharcha|paisa|paise|rupay|rupees|lagega|lagenge|cost)\b/g, " cost "],
    [/\b(kharcha|kimat|keemat|daam|rate)\b/g, " cost "],
    [/\b(kitna|kitni)\s*average\b/g, " mileage "],
    [/\b(petrol|diesel|fuel|tel)\s*(jaldi|jldi|bahut|zyada|jyada)?\s*(khatam|khtm|kha\s*rahi|kha\s*raha|peeti|pita|lagta)\w*/g, " fuel consumption "],
    [/\baverage\s*(kam|nahi|nhi|kitna|kitni|de)\w*/g, " mileage "],
    [/\b(kab|when)\s*(hai|h|tak)?\b/g, " when "],
    [/\b(paas|pass|nazdeek|najdik|near\s*me|nearby|aas\s*paas)\b/g, " near "],
    [/\b(kya\s*karu|kya\s*karun|kya\s*kare|what\s*should\s*i\s*do|what\s*now|now\s*what)\b/g, " what next "],
    [/\b(madad|help\s*karo|help\s*kar)\b/g, " help "],
    [/\b(shukriya|dhanyavad|dhanyawad|thnx|thx|ty)\b/g, " thanks "],
    [/\b(remind\s*me|reminder\s*laga\w*|yaad\s*dila\w*)\b/g, " remind me "],
    [/\b(gaadi|gadi|gaddi|vehical|vechile|vehicel)\b/g, " vehicle "],
    [/\b(meri|mera|mere|apni|apna)\b/g, " my "],
    [/\b(kharab|kharaab|problem\s*hai|dikkat|issue\s*hai)\b/g, " problem "],
    [/\b(won't|wont|doesn't|doesnt|does not|isn't|isnt|is not)\s*(start|starting|turn on)\b/g, " not start "],
    [/\b(not|no)\s*(starting)\b/g, " not start "],
    [/\bcheck\s*engine\b/g, " check engine warning light "]
];

// Single-word typo fixes -> canonical word.
const WORDS = {
    battry: "battery", batery: "battery", batt: "battery", battey: "battery", baterry: "battery", btry: "battery",
    insurence: "insurance", insurace: "insurance", insuranse: "insurance", insurance: "insurance", insaurance: "insurance", bima: "insurance",
    mechnic: "mechanic", mechanik: "mechanic", machanic: "mechanic", mechanc: "mechanic", mekanik: "mechanic", mistri: "mechanic", mechanics: "mechanic",
    garrage: "garage", garag: "garage", workshp: "workshop",
    servise: "service", sarvice: "service", servce: "service", servicing: "service", serviced: "service",
    tyres: "tyre", tire: "tyre", tires: "tyre", tyer: "tyre", tayar: "tyre", tayre: "tyre", wheel: "tyre", wheels: "tyre",
    brakes: "brake", brak: "brake", breaks: "brake", braking: "brake", brakeing: "brake",
    engin: "engine", enjin: "engine", injan: "engine",
    cluch: "clutch", clucth: "clutch", gears: "gear", gearbox: "gearbox",
    milage: "mileage", millage: "mileage", mailage: "mileage",
    overheating: "overheat", overheats: "overheat", overheated: "overheat", heating: "overheat",
    noises: "noise", sounds: "noise", rattling: "rattle", squeaking: "squeak", squealing: "squeal", knocking: "knock", clunking: "clunk",
    reminders: "reminder", bookings: "booking", appointments: "appointment",
    documents: "document", docs: "document", papers: "document", kagaz: "document", kaagaz: "document",
    licence: "license", dl: "license",
    vehicles: "vehicle", car: "car", cars: "car", bikes: "bike", scooty: "bike", scooter: "bike", motorcycle: "bike",
    thank: "thanks", thankyou: "thanks",
    hii: "hi", hiii: "hi", helo: "hello", hlo: "hello", hey: "hi",
    accidnt: "accident", acident: "accident",
    puc: "puc", pollution: "puc",
    wipers: "wiper", estimate: "estimate", charges: "cost", price: "cost", prices: "cost", costs: "cost", expensive: "cost",
    tow: "towing", towing: "towing", towed: "towing", crane: "towing"
};

function normalize(text) {
    let q = ` ${String(text || "").toLowerCase()} `;
    q = q.replace(/[’']/g, "'");
    PHRASES.forEach(([re, rep]) => { q = q.replace(re, rep); });
    q = q.replace(/[^a-z0-9/+\s'-]/g, " ").replace(/'/g, "");
    q = q.split(/\s+/).filter(Boolean).map(w => WORDS[w] || w).join(" ");
    return ` ${q} `;
}

function escapeRegex(text) {
    return text.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}
// Whole-word (or whole-phrase) match on an already-normalised string.
const has = (q, term) => new RegExp(`(^|\\s)${escapeRegex(term)}(\\s|$)`).test(q);
const hasAny = (q, ...terms) => terms.some(t => has(q, t));

/* =====================================================================
 * 2. Small helpers about the user's data
 * ===================================================================== */

const BIKE_WORDS = ["activa", "splendor", "pulsar", "apache", "jupiter", "access", "ntorq", "classic", "bullet", "royal enfield", "enfield", "himalayan", "hunter",
    "duke", "ktm", "rs 457", "aprilia", "r15", "fz", "mt", "shine", "unicorn", "passion", "glamour", "xpulse", "dominar", "ather", "ola s1", "chetak", "scooty", "bike", "scooter", "dio", "ray zr", "fascino"];

function vehicleKind(v) {
    if (!v) return "car";
    const name = ` ${String(v.name || "").toLowerCase()} `;
    return BIKE_WORDS.some(w => name.includes(` ${w}`) || name.includes(`${w} `)) ? "bike" : "car";
}

function vehicleTitle(v) {
    return `${v.name}${v.number ? ` (${v.number})` : ""}`;
}

// "my swift", "the activa", a registration number... otherwise the active vehicle.
function pickVehicle(q, ctx) {
    const list = ctx.vehicles || [];
    const named = list.find(v => String(v.name || "").toLowerCase().split(/\s+/).some(w => w.length > 2 && has(q, w))
        || (v.number && q.includes(String(v.number).toLowerCase())));
    if (named) return named;
    // "my bike ..." / "my car ...": pick the matching kind if the user has one.
    if (has(q, "bike") || has(q, "car")) {
        const kind = has(q, "bike") ? "bike" : "car";
        if (ctx.vehicle && vehicleKind(ctx.vehicle) === kind) return ctx.vehicle;
        const match = list.find(v => vehicleKind(v) === kind);
        if (match) return match;
    }
    return ctx.vehicle || null;
}

function nextService(vehicle, tz) {
    const dueByDate = vehicle.lastServiceDate ? addDays(vehicle.lastServiceDate, HEALTH_INTERVALS.engineDays) : null;
    const hasKm = vehicle.lastServiceMileage !== null && vehicle.lastServiceMileage !== undefined && vehicle.mileage !== null && vehicle.mileage !== undefined;
    const kmRemaining = hasKm ? HEALTH_INTERVALS.engineKm - (Number(vehicle.mileage) - Number(vehicle.lastServiceMileage)) : null;
    const daysLeft = dueByDate ? daysUntil(dueByDate, tz) : null;
    return { dueByDate, kmRemaining, daysLeft, overdue: (daysLeft !== null && daysLeft < 0) || (kmRemaining !== null && kmRemaining <= 0) };
}

function addMonths(iso, months) {
    const [y, m, d] = iso.split("-").map(Number);
    const date = new Date(Date.UTC(y, m - 1 + months, 1));
    const last = new Date(Date.UTC(date.getUTCFullYear(), date.getUTCMonth() + 1, 0)).getUTCDate();
    date.setUTCDate(Math.min(d, last));
    return date.toISOString().slice(0, 10);
}

const plural = (n, word) => `${n} ${word}${n === 1 ? "" : "s"}`;
const rupees = n => `₹${Number(n).toLocaleString("en-IN")}`;

/* =====================================================================
 * 3. Buttons that can be attached to replies
 * ===================================================================== */

const CATEGORY_TEXT = { battery: "battery", tyres: "tyre", engine: "engine", ac: "AC", oil: "service", car_repair: "repair", electrical: "electrical", towing: "towing", body: "body", other: "" };

const act = {
    mechanics: (category, label) => ({ type: "mechanics", category: category || "all", label: label || `Find ${CATEGORY_TEXT[category] ? `${CATEGORY_TEXT[category]} ` : ""}mechanics near me`, icon: "fa-screwdriver-wrench" }),
    page: (to, label, icon = "fa-arrow-right") => ({ type: "link", to, label, icon }),
    sos: () => ({ type: "sos", to: "/sos", label: "Open Emergency SOS", icon: "fa-truck-medical" }),
    reminder: (reminder, label) => ({ type: "reminder", reminder, label: label || "Set this reminder", icon: "fa-bell" })
};

/* =====================================================================
 * 4. Rough cost guide (INR). Clearly labelled as a rough range.
 * ===================================================================== */

const COSTS = {
    battery: { label: "a new battery", car: [3500, 9000], bike: [1200, 3500] },
    tyres: { label: "one new tyre", car: [3000, 8000], bike: [1200, 3500] },
    puncture: { label: "a puncture repair", car: [100, 300], bike: [50, 150] },
    brakes: { label: "brake pads (one axle)", car: [1500, 4000], bike: [300, 1000] },
    oil: { label: "a general service", car: [3000, 7000], bike: [800, 2000] },
    ac: { label: "an AC gas top-up and check", car: [1500, 3500], bike: null },
    clutch: { label: "a clutch plate replacement", car: [6000, 15000], bike: [1500, 4000] },
    alignment: { label: "wheel alignment + balancing", car: [500, 1200], bike: [200, 500] },
    engine: { label: "an engine diagnosis", car: [500, 1500], bike: [200, 600] }
};

function costAnswer(key, vehicle) {
    const kind = vehicleKind(vehicle);
    const c = COSTS[key];
    if (!c) return null;
    const range = c[kind] || c.car;
    return `For ${c.label} on a ${kind === "bike" ? "two-wheeler" : "car"}, expect roughly **${rupees(range[0])} – ${rupees(range[1])}**.\n\n` +
        "This is only a rough guide; it depends on the model, the brand of parts and your city. " +
        "Each garage on **Find Mechanics** shows its own price range for every service, so you can compare before booking.";
}

/* =====================================================================
 * 5. Topics
 *    terms: { "keyword or phrase": weight }   data: uses the user's saved data
 *    answer(ctx, q, vehicle) => { text, actions }
 * ===================================================================== */

const SAFETY = "⚠️ **Safety first:** ";

function partHistory(vehicle, field, label, verb, interval, warnYears, tz) {
    const date = vehicle[field];
    if (!date) return `I don't have a "${label} last changed" date for **${vehicle.name}** yet. Add it on **My Vehicles** and I can tell you how old they are and when to change them next.`;
    const years = (daysSince(date, tz) / 365).toFixed(1);
    return `**${vehicle.name}'s ${label}** ${verb} last changed on ${formatDate(date)}, about **${years} year(s) ago**.\n\n` +
        `Typical life: ${interval}. ` + (Number(years) >= warnYears ? "That's getting old, so it's worth a check soon." : "That's still well within the normal range.");
}

const TOPICS = [
    /* ---------------- emergencies (checked with high weights) ---------------- */
    {
        id: "brake_fail", label: "Brakes not working", example: "My brakes are not working",
        terms: { "brake fail": 9, "brake failure": 9, "pedal goes to the floor": 9, "cant stop": 6 },
        answer: () => ({
            text: `${SAFETY}if your brakes aren't working:\n\n` +
                "1. Stay calm and **don't switch the engine off** (you'd lose power steering).\n" +
                "2. Pump the brake pedal quickly; it can build some pressure back.\n" +
                "3. **Shift down** gear by gear to slow the vehicle with the engine.\n" +
                "4. Pull the **handbrake slowly and steadily**, not in one jerk.\n" +
                "5. Turn on hazard lights, steer to a safe spot and stop.\n\n" +
                "**Don't drive it again** until a mechanic has checked it. Use SOS if you're stuck.",
            actions: [act.sos(), act.mechanics("car_repair", "Find a mechanic near me")]
        })
    },
    {
        id: "fire", label: "Smoke from the bonnet / fire", example: "There is smoke coming from my engine",
        terms: { fire: 9, "on fire": 9, flames: 9, "smoke from bonnet": 9, "smoke from engine": 9, "smoke engine": 7, "smoke bonnet": 8, "burning smell": 6 },
        answer: () => ({
            text: `${SAFETY}if there's smoke from the bonnet or a burning smell:\n\n` +
                "1. Pull over and **switch the engine off** right away.\n" +
                "2. **Get everyone out** and move well away from the vehicle.\n" +
                "3. **Don't open the bonnet** if you see flames; air makes a fire worse.\n" +
                "4. Call **112** if there are flames.\n\n" +
                "Once it's safe, use **Emergency SOS** to get a mechanic or a tow. Don't restart the vehicle.",
            actions: [act.sos()]
        })
    },
    {
        id: "accident", label: "Accident or breakdown", example: "I had an accident",
        terms: { accident: 9, crash: 8, collided: 8, stranded: 7, breakdown: 7, "broke down": 7, "broken down": 7, stuck: 4, towing: 6, sos: 8, emergency: 7 },
        answer: () => ({
            text: "If you're stranded or had an accident:\n\n" +
                "1. Turn on **hazard lights** and move to a safe place if you can.\n" +
                "2. If anyone is hurt, call **112** first.\n" +
                "3. Open **Emergency SOS**: it alerts nearby garages and the first one to accept comes to you. Your location is shared automatically.\n\n" +
                "For insurance, take photos of the vehicle and the spot, and keep your documents handy (see **Documents**).",
            actions: [act.sos(), act.mechanics("towing", "Find towing near me")]
        })
    },

    /* ---------------- the user's own data ---------------- */
    {
        id: "summary", data: true, label: "Vehicle summary", example: "Give me a summary of my vehicle",
        terms: { summary: 4, overview: 4, "tell me about": 3, details: 2, "check my vehicle": 5, "check my car": 5, status: 2, report: 3 },
        answer: (ctx, q, v) => {
            if (!v) return noVehicle();
            const h = computeVehicleHealth(v, ctx.tz);
            const s = nextService(v, ctx.tz);
            const ins = v.insurance ? daysUntil(v.insurance, ctx.tz) : null;
            const lines = [`**${vehicleTitle(v)}**\n`, `• Fuel: ${v.fuel || "--"} · Mileage: ${Number(v.mileage || 0).toLocaleString("en-IN")} km`];
            lines.push(ins === null ? "• Insurance: not on file" : `• Insurance: ${formatDate(v.insurance)} ${ins < 0 ? `(**expired ${Math.abs(ins)} day(s) ago**)` : ins <= 30 ? `(**renew in ${ins} day(s)**)` : `(valid ${ins} more days)`}`);
            if (s.dueByDate || s.kmRemaining !== null) {
                const parts = [];
                if (s.dueByDate) parts.push(s.daysLeft < 0 ? `overdue by ${s.daysLeft * -1} day(s)` : `due around ${formatDate(s.dueByDate)}`);
                if (s.kmRemaining !== null) parts.push(s.kmRemaining <= 0 ? `overdue by ${Math.abs(s.kmRemaining).toLocaleString("en-IN")} km` : `or in ~${s.kmRemaining.toLocaleString("en-IN")} km`);
                lines.push(`• Next service: ${parts.join(", ")}`);
            } else lines.push("• Next service: add a last-service date on My Vehicles to estimate it");
            lines.push(`• Health: **${h.overall}%** (engine ${h.engine}%, battery ${h.battery}%, tyres ${h.tyre}%, brakes ${h.brake}%)`);
            const next = (ctx.bookings || []).find(b => (b.vehicle ? String(b.vehicle) === String(v.id || v._id) : true));
            if (next) lines.push(`• Upcoming booking: ${next.service} at ${next.mechanic}, ${formatDate(next.confirmedDate || next.date)}`);
            const actions = [];
            if (s.overdue) actions.push(act.mechanics("oil", "Book a service"));
            if (ins !== null && ins <= 30) actions.push(act.reminder({ title: `Renew insurance: ${v.name}`, category: "Insurance", date: ins > 3 ? addDays(v.insurance, -3) : addDays(todayString(ctx.tz), 1), vehicle: v.id || String(v._id) }, "Remind me to renew insurance"));
            actions.push(act.page("/vehicles", "Open My Vehicles", "fa-car"));
            return { text: lines.join("\n"), actions };
        }
    },
    {
        id: "service_due", data: true, category: "oil", label: "Next service", example: "When is my next service due?",
        terms: { "service when": 6, "next service": 7, "service due": 7, "service overdue": 7, "when service": 6, "service kab": 6 },
        match: q => has(q, "service") && hasAny(q, "next", "due", "when", "overdue", "last") ? 6 : 0,
        answer: (ctx, q, v) => {
            if (!v) return noVehicle();
            const s = nextService(v, ctx.tz);
            const lines = [`**Service status for ${vehicleTitle(v)}:**\n`];
            lines.push(v.lastServiceDate ? `• Last service: ${formatDate(v.lastServiceDate)}` : "• No last-service date on file yet. Add it on **My Vehicles** for an accurate estimate.");
            if (s.dueByDate) lines.push(s.daysLeft < 0 ? `• By date: **overdue by ${Math.abs(s.daysLeft)} day(s)** (service every ~12 months)` : `• By date: due around **${formatDate(s.dueByDate)}** (in ${s.daysLeft} day(s))`);
            if (s.kmRemaining !== null) lines.push(s.kmRemaining <= 0 ? `• By distance: **overdue by ${Math.abs(s.kmRemaining).toLocaleString("en-IN")} km** (every ~${HEALTH_INTERVALS.engineKm.toLocaleString("en-IN")} km)` : `• By distance: due in about **${s.kmRemaining.toLocaleString("en-IN")} km**`);
            lines.push("\nWhichever comes first is the one to follow.");
            const actions = [act.mechanics("oil", s.overdue ? "Book a service now" : "Find service centres near me")];
            if (s.dueByDate && s.daysLeft > 3) actions.push(act.reminder({ title: `Service due: ${v.name}`, category: "Service", date: addDays(s.dueByDate, -3), vehicle: v.id || String(v._id) }, "Remind me before it's due"));
            return { text: lines.join("\n"), actions };
        }
    },
    {
        id: "insurance", data: true, label: "Insurance status", example: "Is my insurance about to expire?",
        terms: { insurance: 6, policy: 3, renew: 2, renewal: 2, expire: 2, expiry: 2 },
        answer: (ctx, q, v) => {
            if (!v) return noVehicle();
            if (!v.insurance) return { text: `I don't have an insurance expiry date for **${v.name}**. Add it on **My Vehicles**.`, actions: [act.page("/vehicles", "Open My Vehicles", "fa-car")] };
            const days = daysUntil(v.insurance, ctx.tz);
            const text = `**${v.name}'s insurance** expires on **${formatDate(v.insurance)}**.\n\n` + (days < 0
                ? `⚠️ It **expired ${Math.abs(days)} day(s) ago**. Driving without valid insurance is illegal in India and risky, so renew it today.`
                : days <= 30 ? `⏰ That's in **${days} day(s)**. Renew a few days early to avoid a gap (and keep your no-claim bonus).`
                    : `✅ Valid for another **${days} day(s)**.`);
            const actions = [];
            if (days >= 2) actions.push(act.reminder({ title: `Renew insurance: ${v.name}`, category: "Insurance", date: days > 7 ? addDays(v.insurance, -7) : addDays(todayString(ctx.tz), 1), vehicle: v.id || String(v._id) }, "Remind me to renew"));
            actions.push(act.page("/documents", "Open Documents", "fa-folder-open"));
            return { text, actions };
        }
    },
    {
        id: "health", data: true, label: "Vehicle health", example: "What's my vehicle health score?",
        terms: { health: 5, condition: 3, "health score": 7 },
        answer: (ctx, q, v) => {
            if (!v) return noVehicle();
            const h = computeVehicleHealth(v, ctx.tz);
            const weakest = [["engine", h.engine, "oil"], ["battery", h.battery, "battery"], ["tyres", h.tyre, "tyres"], ["brakes", h.brake, "car_repair"]].sort((a, b) => a[1] - b[1])[0];
            return {
                text: `**${v.name}'s health: ${h.overall}%**\n\n🔧 Engine ${h.engine}% · 🔋 Battery ${h.battery}% · 🛞 Tyres ${h.tyre}% · 🛑 Brakes ${h.brake}%\n\n` +
                    (h.overall >= 75 ? "Looking healthy. Keep up the routine checks."
                        : h.overall >= 50 ? `A few things need attention soon, starting with the **${weakest[0]}** (${weakest[1]}%).`
                            : `Several parts are due. I'd book a check-up soon, starting with the **${weakest[0]}**.`) +
                    "\n\nThe score comes from the service, tyre, brake and battery dates on **My Vehicles**, so keep them up to date.",
                actions: h.overall < 75 ? [act.mechanics(weakest[2], `Get the ${weakest[0]} checked`), act.page("/vehicles", "Update dates", "fa-pen")] : [act.page("/vehicles", "Open My Vehicles", "fa-car")]
            };
        }
    },
    {
        id: "bookings", data: true, label: "My bookings", example: "Do I have any upcoming bookings?",
        terms: { booking: 6, appointment: 6, booked: 5, "my booking": 7, "upcoming booking": 8 },
        answer: ctx => {
            const list = ctx.bookings || [];
            if (!list.length) {
                const last = (ctx.recentDone || [])[0];
                return {
                    text: `You have **no upcoming bookings**.${last ? `\n\nYour last completed service was **${last.service}** at ${last.mechanic} (${formatDate(last.confirmedDate || last.date)}).` : ""}`,
                    actions: [act.mechanics("all", "Book a mechanic"), act.page("/bookings", "Open My Bookings", "fa-calendar-check")]
                };
            }
            const labels = { Requested: "waiting for the garage", TimeProposed: "**the garage suggested a new time, please respond**", Accepted: "confirmed", OnTheWay: "**mechanic on the way**", InProgress: "work in progress" };
            const lines = list.slice(0, 4).map(b => `• **${b.service}** at ${b.mechanic}, ${formatDate(b.confirmedDate || b.date)} ${b.confirmedTime || b.time} (${labels[b.status] || b.status})`);
            return { text: `You have ${plural(list.length, "active booking")}:\n\n${lines.join("\n")}`, actions: [act.page("/bookings", "Open My Bookings", "fa-calendar-check")] };
        }
    },
    {
        id: "reminders", data: true, label: "My reminders", example: "What reminders do I have?",
        terms: { "my reminder": 7, "upcoming reminder": 7, "show reminder": 6, "what reminder": 6, "list reminder": 6 },
        match: q => has(q, "reminder") && !has(q, "remind me") && !hasAny(q, "set", "add", "create", "make") ? 4 : 0,
        answer: ctx => {
            const list = ctx.reminders || [];
            if (!list.length) return { text: "You have **no upcoming reminders**. Want me to set one? Try \"remind me to check tyre pressure next week\".", actions: [act.page("/reminders", "Open Reminders", "fa-bell")] };
            const lines = list.slice(0, 5).map(r => {
                const d = daysUntil(r.date, ctx.tz);
                return `• **${r.title}** · ${formatDate(r.date)} (${d < 0 ? `overdue ${Math.abs(d)}d` : d === 0 ? "today" : `in ${d}d`})`;
            });
            return { text: `Your next reminders:\n\n${lines.join("\n")}`, actions: [act.page("/reminders", "Open Reminders", "fa-bell")] };
        }
    },
    {
        id: "documents", data: true, label: "My documents", example: "Are any of my documents expiring?",
        terms: { document: 5, rc: 5, "registration certificate": 6, puc: 5, license: 5, "driving license": 6 },
        answer: ctx => {
            const list = ctx.documents || [];
            const soon = list.filter(d => d.expiry && daysUntil(d.expiry, ctx.tz) <= 60).sort((a, b) => a.expiry.localeCompare(b.expiry));
            if (!list.length) return { text: "You haven't uploaded any documents yet. Add your **RC, insurance, PUC and licence** on the Documents page and I'll warn you before they expire.", actions: [act.page("/documents", "Open Documents", "fa-folder-open")] };
            if (!soon.length) return { text: `All ${plural(list.length, "document")} look fine. Nothing expires in the next 60 days. ✅`, actions: [act.page("/documents", "Open Documents", "fa-folder-open")] };
            const lines = soon.slice(0, 5).map(d => {
                const n = daysUntil(d.expiry, ctx.tz);
                return `• **${d.name}** (${d.category}) · ${n < 0 ? `**expired ${Math.abs(n)} day(s) ago**` : `expires in **${n} day(s)**`}`;
            });
            const first = soon[0];
            const actions = [act.page("/documents", "Open Documents", "fa-folder-open")];
            if (daysUntil(first.expiry, ctx.tz) > 2) actions.unshift(act.reminder({ title: `Renew ${first.name}`, category: ["Insurance", "PUC", "RC"].includes(first.category) ? first.category : "Other", date: addDays(first.expiry, -3) }, `Remind me to renew ${first.category}`));
            return { text: `Documents that need attention:\n\n${lines.join("\n")}`, actions };
        }
    },
    {
        id: "my_vehicles", data: true, label: "My vehicles", example: "Which vehicles do I have?",
        terms: { "my vehicle": 3, "which car do i have": 8, "how many vehicles": 8, "what car do i have": 8, "my vehicles": 6 },
        answer: ctx => {
            const list = ctx.vehicles || [];
            if (!list.length) return noVehicle();
            const lines = list.map(v => `• **${vehicleTitle(v)}**${v.active ? " · active" : ""} · health ${computeVehicleHealth(v, ctx.tz).overall}%`);
            return { text: `You have ${plural(list.length, "vehicle")}:\n\n${lines.join("\n")}\n\nAsk about any of them by name, e.g. "when is the ${list[0].name} due for service?"`, actions: [act.page("/vehicles", "Open My Vehicles", "fa-car")] };
        }
    },

    /* ---------------- troubleshooting ---------------- */
    {
        id: "not_start", category: "battery", label: "Vehicle won't start", example: "My car won't start",
        terms: { "not start": 8, "starting problem": 8, "self not working": 7, crank: 3, clicking: 3, click: 2 },
        answer: (ctx, q, v) => {
            const bike = vehicleKind(v) === "bike";
            const battYears = v && v.batteryChangedDate ? daysSince(v.batteryChangedDate, ctx.tz) / 365 : null;
            return {
                text: `**If your ${bike ? "bike" : "car"} won't start**, check in this order:\n\n` +
                    "1. 🔋 **Battery:** dim lights, a clicking sound or a weak horn usually means a weak battery.\n" +
                    `2. ⛽ **Fuel:** sounds obvious, but check the gauge${bike ? " and the fuel tap (reserve)" : ""}.\n` +
                    (bike ? "3. 🦶 **Kill switch & side stand:** the engine kill switch must be ON and the side stand up.\n4. 🔑 Try the **kick start** if there is one.\n"
                        : "3. 🔑 **Key / gear:** keep the car in Park or Neutral with the clutch pressed; try the spare key.\n4. ⚙️ If it cranks but doesn't fire, it's likely fuel or ignition: a mechanic job.\n") +
                    (battYears !== null ? `\nYour battery is about **${battYears.toFixed(1)} years old**${battYears >= 4 ? ", so it's the most likely cause." : "."}` : "") +
                    "\nA jump start often gets you going. If you're stuck on the road, use SOS.",
                actions: [act.mechanics("battery", "Find battery help near me"), act.sos()]
            };
        }
    },
    {
        id: "jump_start", category: "battery", label: "How to jump-start", example: "How do I jump start my car?",
        terms: { "jump start": 9, jumpstart: 9, "push start": 7, "jumper cable": 8 },
        answer: () => ({
            text: "**How to jump-start safely:**\n\n" +
                "1. Park the donor vehicle close (not touching), both engines off.\n" +
                "2. **Red (+)** clamp on the dead battery's +, then on the donor's +.\n" +
                "3. **Black (–)** on the donor's –, then on bare metal on the dead car (not its battery).\n" +
                "4. Start the donor, wait 1–2 minutes, then start the dead vehicle.\n" +
                "5. Remove cables in reverse order and drive for 20+ minutes to recharge.\n\n" +
                "If it dies again soon, the battery needs replacing.",
            actions: [act.mechanics("battery", "Find battery service near me")]
        })
    },
    {
        id: "battery", category: "battery", partField: "batteryChangedDate", label: "Battery problems", example: "My battery keeps dying",
        terms: { battery: 5, dead: 2, drain: 3, draining: 3, weak: 1, terminal: 2, corrosion: 2, "battery light": 6 },
        answer: (ctx, q, v) => {
            const years = v && v.batteryChangedDate ? daysSince(v.batteryChangedDate, ctx.tz) / 365 : null;
            return {
                text: "**Battery checklist:**\n\n" +
                    "• Dim headlights, slow cranking or clicking = weak battery.\n" +
                    "• White/green powder on the terminals = corrosion; clean it and tighten the clamps.\n" +
                    "• A **battery warning light while driving** points to the alternator/charging, not the battery.\n" +
                    "• Short trips and lights left on drain it; most batteries last **3–5 years**.\n" +
                    (years !== null ? `\nYour **${v.name}'s battery** is about **${years.toFixed(1)} years old**${years >= 4 ? ". That's near the end of its life." : "."}\n` : "") +
                    "\nMost garages test a battery for free or very cheaply.",
                actions: [act.mechanics("battery", "Find battery service near me")]
            };
        }
    },
    {
        id: "tyre", category: "tyres", label: "Tyre / puncture", example: "I have a flat tyre",
        terms: { tyre: 4, puncture: 7, flat: 4, "tyre pressure": 5, "tyre pressure low": 7, tread: 4, "air pressure": 4, burst: 6, alloy: 2 },
        answer: (ctx, q, v) => {
            const flat = hasAny(q, "puncture", "flat", "burst", "tyre pressure low");
            const bike = vehicleKind(v) === "bike";
            const age = v && v.tyresChangedDate ? daysSince(v.tyresChangedDate, ctx.tz) / 365 : null;
            return {
                text: flat
                    ? `**Flat or punctured tyre:**\n\n1. Slow down and pull over somewhere safe; turn on hazards.\n2. **Don't keep driving** on a flat; it ruins the tyre${bike ? "" : " and the rim"}.\n3. ${bike ? "Walk it to the nearest puncture shop if it's close, or" : "Fit the spare if you know how, or"} use a tubeless repair kit.\n4. Otherwise book a mechanic who comes to you, or use SOS.\n\nTubeless puncture repair is cheap and quick at most shops.`
                    : `**Tyre care basics:**\n\n• Check pressure every 2 weeks when cold (the right value is on the door sticker or the manual).\n• Replace when the tread is below about **1.6 mm** or you see cracks/bulges.\n• Rotate every ~10,000 km and get alignment checked if the vehicle pulls.\n${age !== null ? `\nYour tyres were changed about **${age.toFixed(1)} years ago**${age >= 3 ? ", so check them soon." : "."}` : ""}`,
                actions: flat ? [act.mechanics("tyres", "Find tyre help near me"), act.sos()] : [act.mechanics("tyres", "Find tyre shops near me")]
            };
        }
    },
    {
        id: "brakes", category: "car_repair", label: "Brake noise / brake problems", example: "My brakes are making a squeaking noise",
        terms: { brake: 5, "brake noise": 7, "brake pad": 6, "brake pads": 6, "soft pedal": 6, spongy: 4 },
        answer: () => ({
            text: "**Brake warning signs:**\n\n" +
                "• **Squeal** when braking: pads are getting thin (they have a built-in squeaker).\n" +
                "• **Grinding:** pads are worn to the metal. Get them changed **now**; it damages the discs.\n" +
                "• **Soft or spongy pedal:** air or a leak in the brake fluid. Don't drive far.\n" +
                "• **Pulling to one side** when braking: a sticking caliper.\n" +
                "• **Vibration** in the steering when braking: warped discs.\n\n" +
                "Brakes aren't worth waiting on. A check is quick and cheap.",
            actions: [act.mechanics("car_repair", "Find brake service near me")]
        })
    },
    {
        id: "overheat", category: "engine", label: "Engine overheating", example: "My engine is overheating",
        terms: { overheat: 7, temperature: 3, coolant: 5, radiator: 5, steam: 5, "temperature gauge": 6 },
        answer: () => ({
            text: `${SAFETY}if the engine is overheating:\n\n` +
                "1. Turn the AC off and the **heater on full** (it pulls heat away from the engine).\n" +
                "2. Pull over and **switch off** once it's safe.\n" +
                "3. **Never open the radiator cap while it's hot.** It can spray boiling coolant.\n" +
                "4. After 30+ minutes, check the coolant level and look for leaks under the car.\n" +
                "5. If the gauge goes into the red again, **don't keep driving**; it can wreck the engine.",
            actions: [act.mechanics("engine", "Find engine help near me"), act.sos()]
        })
    },
    {
        id: "warning_light", category: "electrical", label: "Dashboard warning light", example: "What does the check engine light mean?",
        terms: { "warning light": 7, "dashboard light": 7, "check engine": 7, "engine light": 7, "oil light": 7, abs: 4, "light on": 3, indicator: 2, tpms: 4 },
        answer: (ctx, q) => {
            let specific = "";
            if (hasAny(q, "oil light", "oil")) specific = "🛢️ **Oil pressure light (red):** stop as soon as it's safe and switch off. Low oil pressure can destroy the engine within minutes. Check the oil level.\n\n";
            else if (hasAny(q, "battery light", "battery")) specific = "🔋 **Battery light while driving:** the alternator isn't charging. You have limited time before the car dies, so head to a garage.\n\n";
            else if (hasAny(q, "check engine", "engine light")) specific = "🟡 **Check-engine light:** steady = get it scanned soon (often a sensor or loose fuel cap). **Flashing** = misfire; slow down and get it checked today.\n\n";
            else if (has(q, "abs")) specific = "🟡 **ABS light:** normal brakes still work, but anti-lock won't. Get it checked soon.\n\n";
            else if (has(q, "tpms")) specific = "🟡 **Tyre pressure (TPMS) light:** one or more tyres are low. Check and fill them.\n\n";
            return {
                text: `${specific}**Quick colour guide:**\n🔴 **Red** (oil, brakes, temperature, battery): stop safely and check.\n🟡 **Yellow/orange** (check engine, ABS, TPMS): get it checked soon.\n🟢🔵 **Green/blue**: just information (headlights, indicators).\n\nTell me which light it is for a more specific answer.`,
                actions: [act.mechanics("electrical", "Find a mechanic to scan it")]
            };
        }
    },
    {
        id: "electrical", category: "electrical", label: "Lights / horn / electrical", example: "My headlight is not working",
        terms: { headlight: 7, headlights: 7, "tail light": 7, horn: 6, fuse: 6, wiring: 6, "power window": 7, indicator: 3, "electrical": 5, "short circuit": 7, "music system": 4 },
        answer: () => ({
            text: "**Lights, horn or other electrics not working:**\n\n" +
                "1. 🔌 **Fuse first:** check the fuse box (location is in the manual). A blown fuse is the most common, cheapest fix.\n" +
                "2. 💡 **Bulb:** if only one light is out, the bulb has probably gone.\n" +
                "3. 🔋 **Several things weak at once** (dim lights, slow windows, weak horn) points to the battery or alternator.\n" +
                "4. 🔥 A burning plastic smell = stop and get the wiring checked; don't keep using it.\n\n" +
                "Note: a non-working headlight, tail light or indicator can get you fined, so fix it soon.",
            actions: [act.mechanics("electrical", "Find an auto electrician near me")]
        })
    },
    {
        id: "smoke", category: "engine", label: "Exhaust smoke", example: "White smoke from the exhaust",
        terms: { smoke: 5, exhaust: 4, silencer: 4, "white smoke": 7, "black smoke": 7, "blue smoke": 7 },
        answer: () => ({
            text: "**Exhaust smoke colour tells you a lot:**\n\n" +
                "⚪ **Thick white, keeps going:** coolant burning, possibly the head gasket. Get it checked soon.\n" +
                "🔵 **Blue/grey:** engine oil burning (worn rings or valve seals). Keep an eye on the oil level.\n" +
                "⚫ **Black:** too much fuel: often a dirty air filter or injector issue; mileage drops too.\n\n" +
                "A little white vapour on a cold morning is just condensation, which is normal.",
            actions: [act.mechanics("engine", "Find engine diagnosis near me")]
        })
    },
    {
        id: "noise", category: "car_repair", label: "Strange noises", example: "My car makes a rattling noise",
        terms: { noise: 4, rattle: 5, squeak: 4, squeal: 4, knock: 5, clunk: 5, grinding: 4, whining: 4, humming: 3 },
        answer: () => ({
            text: "**Noises and what they usually mean:**\n\n" +
                "• **Squeal on start-up / when turning AC on:** loose or worn belt.\n" +
                "• **Rattle over bumps:** loose heat shield, exhaust mount or suspension link.\n" +
                "• **Clunk when turning or over bumps:** worn suspension bushes or links.\n" +
                "• **Knocking from the engine:** low oil or wrong fuel. Check oil soon.\n" +
                "• **Humming that rises with speed:** wheel bearing.\n" +
                "• **Grinding when braking:** worn brake pads, **urgent**.\n\n" +
                "Tell me *when* it happens (braking, turning, bumps, idling) and I can narrow it down.",
            actions: [act.mechanics("car_repair", "Find a mechanic near me")]
        })
    },
    {
        id: "ac", category: "ac", label: "AC not cooling", example: "My AC is not cooling",
        terms: { ac: 6, "ac not cooling": 9, "not cooling": 7, cooling: 3, "air conditioner": 7, "air conditioning": 7, heater: 3, blower: 4 },
        answer: () => ({
            text: "**If the AC isn't cooling well:**\n\n" +
                "1. ❄️ **Cabin filter:** a clogged filter is the most common cause (cheap fix).\n" +
                "2. 🌡️ **Low gas:** if cooling got weaker over months, it needs a top-up and leak check.\n" +
                "3. 🌀 **Compressor:** listen for a click when you switch AC on. No click = electrical or compressor issue.\n" +
                "4. 🍃 **Condenser** (in front of the radiator) blocked with dirt.\n\n" +
                "Gas top-ups and compressor work need a mechanic.",
            actions: [act.mechanics("ac", "Find AC repair near me")]
        })
    },
    {
        id: "steering", category: "tyres", costKey: "alignment", label: "Pulling / vibration / steering", example: "My car pulls to the left",
        terms: { pulling: 6, pulls: 5, steering: 5, alignment: 7, vibration: 5, vibrates: 5, wobble: 5, shaking: 4, balancing: 5 },
        answer: () => ({
            text: "**If the vehicle pulls to one side or vibrates:**\n\n" +
                "1. 🛞 Check all tyre pressures first; uneven pressure is the #1 cause.\n" +
                "2. 📐 **Wheel alignment** is off, especially after a pothole.\n" +
                "3. ⚖️ **Vibration at 60–80 km/h** usually means wheel balancing.\n" +
                "4. 🛑 Pulls only when braking: a sticking brake caliper.\n\n" +
                "Alignment + balancing is quick and inexpensive at most tyre shops.",
            actions: [act.mechanics("tyres", "Find alignment near me")]
        })
    },
    {
        id: "clutch", category: "car_repair", costKey: "clutch", label: "Clutch / gears", example: "My clutch feels hard",
        terms: { clutch: 7, gear: 5, gearbox: 7, transmission: 7, "hard to shift": 7, slipping: 4 },
        answer: () => ({
            text: "**Clutch and gearbox warning signs:**\n\n" +
                "• Engine revs rise but speed doesn't: **clutch slipping**.\n" +
                "• Clutch biting very high, or a burning smell in traffic: clutch plate wearing out.\n" +
                "• Grinding or hard gear changes: clutch not releasing fully, or low gearbox oil.\n" +
                "• Gear jumping out on its own: gearbox wear, so get it checked soon.\n\n" +
                "Caught early, it's often just an adjustment; left late, it's a full clutch job.",
            actions: [act.mechanics("car_repair", "Find a mechanic near me")]
        })
    },
    {
        id: "oil", category: "oil", label: "Engine oil", example: "When should I change engine oil?",
        terms: { "engine oil": 7, "oil change": 8, oil: 4, lubricant: 4, "oil leak": 7 },
        answer: (ctx, q, v) => ({
            text: "**Engine oil basics:**\n\n" +
                `• Change it every **${vehicleKind(v) === "bike" ? "3,000–5,000 km" : "10,000 km or 12 months"}** (check your manual; synthetic oils last longer).\n` +
                "• Check the level once a month on flat ground with the engine cold (between the two marks on the dipstick).\n" +
                "• Dark and gritty, or a burnt smell = change it.\n" +
                "• Drops under the vehicle = a leak, so get it looked at.\n\n" +
                "An oil change is part of a general service.",
            actions: [act.mechanics("oil", "Book a service near me")]
        })
    },
    {
        id: "mileage", label: "Improve mileage", example: "How can I improve my mileage?",
        terms: { mileage: 7, "fuel efficiency": 8, "fuel economy": 8, average: 3, "fuel consumption": 7, "fuel saving": 7 },
        answer: (ctx, q, v) => {
            const s = v ? nextService(v, ctx.tz) : null;
            return {
                text: "**Easy ways to get better mileage:**\n\n" +
                    "• Keep the **tyre pressure right**; low pressure alone can cost 5–10%.\n" +
                    "• Drive smoothly: gentle acceleration, steady speed (about 50–70 km/h on highways for most vehicles).\n" +
                    "• Use the right gear and don't idle for long.\n" +
                    "• Clean **air filter**, correct engine oil and regular service.\n" +
                    "• Remove extra weight; for cars, use the AC sensibly and keep windows up at speed.\n" +
                    (s && s.overdue ? `\nYour **${v.name} is overdue for a service**, which often hurts mileage.` : "") +
                    "\nIf mileage dropped suddenly, check tyres, brakes (dragging) and the air filter.",
                actions: s && s.overdue ? [act.mechanics("oil", "Book a service")] : []
            };
        }
    },
    {
        id: "monsoon", label: "Rain / monsoon driving", example: "Tips for driving in the rain",
        terms: { wiper: 6, rain: 5, monsoon: 7, fog: 5, waterlogged: 7, flood: 6, "water logging": 7, visibility: 4, windshield: 4 },
        answer: () => ({
            text: "**Rain and monsoon tips:**\n\n" +
                "• Replace **wipers** if they streak (every 6–12 months).\n" +
                "• Check **tyre tread**; worn tyres aquaplane easily.\n" +
                "• Use low beam/fog lamps in heavy rain, never high beam.\n" +
                "• **Avoid waterlogged roads** where you can't see the depth. If water enters the engine, don't try to restart it; call for help.\n" +
                "• Brake earlier and leave extra distance.",
            actions: []
        })
    },
    {
        id: "road_trip", label: "Road trip checklist", example: "What should I check before a long trip?",
        terms: { "road trip": 8, "long drive": 8, "long trip": 8, highway: 4, "long journey": 8, trip: 3, travel: 2 },
        answer: (ctx, q, v) => {
            const notes = [];
            if (v) {
                const s = nextService(v, ctx.tz);
                const ins = v.insurance ? daysUntil(v.insurance, ctx.tz) : null;
                if (s.overdue) notes.push(`⚠️ Your **${v.name} is overdue for service**; get it done before the trip.`);
                if (ins !== null && ins < 15) notes.push(ins < 0 ? "⚠️ Your **insurance has expired**; renew before you go." : `⚠️ Insurance expires in **${ins} day(s)**.`);
            }
            return {
                text: "**Before a long trip:**\n\n✅ Tyre pressure, tread and the spare\n✅ Engine oil and coolant level\n✅ Brakes feel firm\n✅ Battery terminals tight and clean\n✅ All lights and wipers working\n✅ RC, insurance, PUC and licence with you" +
                    (notes.length ? `\n\n${notes.join("\n")}` : ""),
                actions: [act.mechanics("oil", "Book a pre-trip check-up"), act.page("/documents", "Check my documents", "fa-folder-open")]
            };
        }
    },
    {
        id: "maintenance", category: "oil", label: "Maintenance plan", example: "Make a maintenance plan for my vehicle",
        terms: { service: 2, maintenance: 5, "maintenance plan": 8, checklist: 5, "service schedule": 8, schedule: 2, routine: 3, upkeep: 4 },
        answer: (ctx, q, v) => {
            const bike = vehicleKind(v) === "bike";
            return {
                text: `**A simple maintenance plan${v ? ` for your ${v.name}` : ""}:**\n\n` +
                    "🗓️ **Every 2 weeks:** tyre pressure, lights, wipers/horn\n" +
                    "🗓️ **Every month:** engine oil and coolant level, battery terminals\n" +
                    `🗓️ **Every ${bike ? "3,000–5,000 km" : "10,000 km / 12 months"}:** general service with oil + filter change\n` +
                    "🗓️ **Every year:** brakes check, AC service, wheel alignment\n" +
                    "🗓️ **Keep an eye on:** insurance, PUC (every 6–12 months) and licence renewals\n\n" +
                    "I can set reminders for any of these. Just say \"remind me to …\".",
                actions: [act.page("/reminders", "Open Reminders", "fa-bell")]
            };
        }
    },
    {
        id: "ev", label: "Electric vehicle tips", example: "How do I take care of my EV battery?",
        terms: { ev: 7, electric: 5, charging: 6, charger: 5, range: 3, "range anxiety": 7 },
        answer: () => ({
            text: "**EV care tips:**\n\n" +
                "• For daily use, charge to **~80%** and avoid running below **20%**; it extends battery life.\n" +
                "• Use fast charging when you need it, but don't rely on it every day.\n" +
                "• Park in the shade in summer; heat is the battery's biggest enemy.\n" +
                "• Tyres and brakes still need checks (EV brakes wear slower thanks to regen).\n" +
                "• Range drops with high speed, heavy AC use and low tyre pressure.",
            actions: []
        })
    },

    /* ---------------- app actions ---------------- */
    {
        id: "mechanic", label: "Find a mechanic", example: "Find a mechanic near me",
        terms: { "needs service": 8, "needs a service": 8, "need servicing": 7, "need a service": 7, "need service": 7, "get my vehicle serviced": 8, "get a service": 7, mechanic: 6, garage: 5, workshop: 5, "repair shop": 6, "service centre": 6, "service center": 6, near: 2, book: 3, "book service": 7 },
        answer: () => ({
            text: "Sure, here are mechanics near you. 🔧\n\nTell me the problem (battery, tyre, AC, brakes, service…) and I'll show the right specialists. You can also filter by **Cars / Bikes** and **Comes to me** on **Find Mechanics**.",
            actions: [act.mechanics("all", "Show mechanics near me")]
        })
    },
    {
        id: "cost", label: "Repair cost", example: "How much does a battery cost?",
        terms: { cost: 6, estimate: 5, quote: 5, "how much": 5, budget: 3 },
        answer: (ctx, q, v) => {
            const key = (hasAny(q, "battery") && "battery") || (hasAny(q, "puncture", "flat") && "puncture") || (hasAny(q, "tyre") && "tyres")
                || (hasAny(q, "brake") && "brakes") || (hasAny(q, "ac", "cooling") && "ac") || (hasAny(q, "clutch") && "clutch")
                || (hasAny(q, "alignment", "pulling", "steering") && "alignment") || (hasAny(q, "service", "oil", "maintenance") && "oil")
                || (hasAny(q, "engine", "overheat", "smoke") && "engine") || ctx.lastCostKey || null;
            if (key) {
                const cat = { battery: "battery", puncture: "tyres", tyres: "tyres", brakes: "car_repair", ac: "ac", clutch: "car_repair", alignment: "tyres", oil: "oil", engine: "engine" }[key];
                return { text: costAnswer(key, v), actions: [act.mechanics(cat, "Compare garage prices")] };
            }
            return {
                text: "Repair costs depend on the job. Tell me what needs fixing, for example:\n\n• \"How much is a new battery?\"\n• \"Cost of a general service?\"\n• \"Brake pad replacement price?\"\n\nEach garage on **Find Mechanics** also shows its own price range per service.",
                actions: [act.mechanics("all", "Compare garage prices")]
            };
        }
    },
    {
        id: "set_reminder", label: "Set a reminder", example: "Remind me to check tyre pressure next week",
        terms: { "remind me": 14, "set a reminder": 14, "set reminder": 14, "add reminder": 14, "create reminder": 14, "new reminder": 12 },
        answer: (ctx, q, v, raw) => {
            const parsed = parseReminder(raw, ctx);
            if (!parsed) {
                return { text: "Sure! When should I remind you, and about what? For example: \"remind me to renew PUC on 15 December\" or \"remind me to check tyre pressure in 2 weeks\".", actions: [act.page("/reminders", "Open Reminders", "fa-bell")] };
            }
            if (v && !parsed.vehicle) parsed.vehicle = v.id || String(v._id);
            return {
                text: `I can set this reminder:\n\n🔔 **${parsed.title}**\n📅 ${formatDate(parsed.date)}${v ? ` · ${v.name}` : ""}\n\nTap **Confirm** to save it to your Reminders.`,
                actions: [act.reminder(parsed, "Confirm reminder")]
            };
        }
    },

    /* ---------------- conversation ---------------- */
    {
        id: "help", label: "What can you do?", example: "What can you do?",
        terms: { help: 3, "what can you do": 9, "who are you": 9, "what are you": 7, features: 4 },
        answer: () => ({
            text: "**I'm AutoNexus AI.** I can:\n\n" +
                "🩺 **Troubleshoot**: won't start, brakes, noises, AC, warning lights, overheating, smoke\n" +
                "🚗 **Check your data**: next service, insurance, health score, bookings, reminders, documents\n" +
                "🔧 **Find mechanics** near you for the exact problem\n" +
                "🔔 **Set reminders**: \"remind me to renew PUC next month\"\n" +
                "💰 **Rough costs**: battery, tyres, service, brakes…\n" +
                "🚨 **Emergencies**: I'll point you to SOS straight away\n\n" +
                "Ask in English or Hinglish, like \"gaadi start nahi ho rahi\".",
            actions: []
        })
    },
    { id: "thanks", label: "Thanks", terms: { thanks: 6, "thank you": 6, great: 1, awesome: 1, nice: 1 }, answer: () => ({ text: "Anytime! 🚗 Drive safe, and ask me whenever something feels off.", actions: [] }) },
    { id: "bye", label: "Bye", terms: { bye: 6, goodbye: 6, "see you": 5, "good night": 5 }, answer: () => ({ text: "Take care and drive safe! 👋", actions: [] }) },
    {
        id: "greeting", label: "Hello", terms: { hi: 2, hello: 2, namaste: 2, "good morning": 2, "good evening": 2, yo: 1 },
        answer: ctx => ({ text: `Hi${ctx.userName ? ` ${ctx.userName.split(" ")[0]}` : ""}! 👋 What can I help with: a problem with your vehicle, your next service, or finding a mechanic?`, actions: [] })
    },
    {
        id: "diagnose", label: "Diagnose a problem", example: "My car has a problem",
        terms: { problem: 3, issue: 3, symptom: 3, symptoms: 3, diagnose: 5, diagnosis: 5, "something wrong": 5, "not working": 2 },
        answer: () => ({
            text: "Let's narrow it down. 🩺 What are you noticing?\n\n• **Starting**: won't start, clicking, slow crank\n• **Sounds**: squeal, grinding, rattle, knocking\n• **Warning light**: which one?\n• **Driving**: pulling, vibration, soft brakes\n• **Temperature / AC**: overheating, AC not cooling\n• **Smoke**: white, blue or black\n\nDescribe it in your own words, e.g. \"grinding noise when I brake\".",
            actions: []
        })
    }
];

const TOPIC_BY_ID = Object.fromEntries(TOPICS.map(t => [t.id, t]));
const DATA_FOLLOW_PARTS = [
    { terms: ["battery"], field: "batteryChangedDate", label: "battery", verb: "was", interval: "about 3–5 years", warn: 4, category: "battery" },
    { terms: ["tyre"], field: "tyresChangedDate", label: "tyres", verb: "were", interval: "about 3 years / 40,000 km", warn: 2.5, category: "tyres" },
    { terms: ["brake"], field: "brakesChangedDate", label: "brakes", verb: "were", interval: "about 2 years", warn: 1.7, category: "car_repair" }
];

function noVehicle() {
    return { text: "You haven't added a vehicle yet. 🚗 Add one on **My Vehicles** and I'll be able to answer about its service, insurance, tyres, brakes and battery.", actions: [act.page("/vehicles", "Add a vehicle", "fa-plus")] };
}

/* =====================================================================
 * 6. Reminder parsing: "remind me to renew PUC in 2 weeks"
 * ===================================================================== */

const MONTHS = ["jan", "feb", "mar", "apr", "may", "jun", "jul", "aug", "sep", "oct", "nov", "dec"];

function parseReminder(raw, ctx) {
    const text = String(raw || "");
    const low = text.toLowerCase();
    const today = todayString(ctx.tz);
    let date = null;
    let m;
    if (/\btomorrow\b|\bkal\b/.test(low)) date = addDays(today, 1);
    else if (/\bday after tomorrow\b|\bparso\b/.test(low)) date = addDays(today, 2);
    else if ((m = low.match(/\bin\s+(\d{1,3}|a|an|one|two|three|four|six)\s+(day|days|week|weeks|month|months|year|years)\b/))) {
        const words = { a: 1, an: 1, one: 1, two: 2, three: 3, four: 4, six: 6 };
        const n = words[m[1]] || Number(m[1]);
        if (m[2].startsWith("day")) date = addDays(today, n);
        else if (m[2].startsWith("week")) date = addDays(today, n * 7);
        else if (m[2].startsWith("month")) date = addMonths(today, n);
        else date = addMonths(today, n * 12);
    } else if (/\bnext week\b|\bagle hafte\b/.test(low)) date = addDays(today, 7);
    else if (/\bnext month\b|\bagle mahine\b/.test(low)) date = addMonths(today, 1);
    else if (/\bnext year\b/.test(low)) date = addMonths(today, 12);
    else if ((m = low.match(/\b(\d{1,2})(?:st|nd|rd|th)?\s+(jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)[a-z]*\b/)) || (m = low.match(/\b(jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)[a-z]*\s+(\d{1,2})(?:st|nd|rd|th)?\b/))) {
        const day = Number(/\d/.test(m[1]) ? m[1] : m[2]);
        const mon = MONTHS.indexOf((/\d/.test(m[1]) ? m[2] : m[1]).slice(0, 3));
        let year = Number(today.slice(0, 4));
        let iso = `${year}-${String(mon + 1).padStart(2, "0")}-${String(day).padStart(2, "0")}`;
        if (iso <= today) { year += 1; iso = `${year}-${String(mon + 1).padStart(2, "0")}-${String(day).padStart(2, "0")}`; }
        if (!Number.isNaN(Date.parse(iso))) date = iso;
    } else if ((m = low.match(/\b(\d{1,2})[/-](\d{1,2})(?:[/-](\d{2,4}))?\b/))) {
        const day = Number(m[1]); const mon = Number(m[2]);
        let year = m[3] ? Number(m[3].length === 2 ? `20${m[3]}` : m[3]) : Number(today.slice(0, 4));
        let iso = `${year}-${String(mon).padStart(2, "0")}-${String(day).padStart(2, "0")}`;
        if (!m[3] && iso <= today) { year += 1; iso = `${year}-${String(mon).padStart(2, "0")}-${String(day).padStart(2, "0")}`; }
        if (mon >= 1 && mon <= 12 && day >= 1 && day <= 31) date = iso;
    }
    // Title: the bit after "to" / "about", without the date words.
    let title = (text.match(/\b(?:to|about|for)\s+(.+)/i) || [])[1] || "";
    title = title.replace(/\b(tomorrow|day after tomorrow|next (week|month|year)|in\s+\S+\s+(days?|weeks?|months?|years?)|on\s+.+$|by\s+.+$)\b.*$/i, "").replace(/[.?!]+$/, "").trim();
    if (!title) {
        if (/insurance/i.test(low)) title = "Renew insurance";
        else if (/\bpuc\b|pollution/i.test(low)) title = "Renew PUC";
        else if (/service/i.test(low)) title = "Vehicle service";
        else if (/tyre|tire/i.test(low)) title = "Check tyres";
    }
    if (!date || !title) return null;
    title = title.charAt(0).toUpperCase() + title.slice(1);
    const category = /insurance/i.test(title) ? "Insurance" : /\bpuc\b|pollution/i.test(title) ? "PUC" : /\brc\b/i.test(title) ? "RC"
        : /tyre|tire/i.test(title) ? "Tyres" : /battery/i.test(title) ? "Battery" : /service|oil/i.test(title) ? "Service" : "Other";
    return { title: title.slice(0, 120), date, category };
}

/* =====================================================================
 * 7. Picking the topic
 * ===================================================================== */

function scoreTopics(q) {
    return TOPICS.map(t => {
        let score = 0;
        Object.entries(t.terms || {}).forEach(([term, weight]) => { if (has(q, term)) score += weight; });
        if (t.match) score = Math.max(score, t.match(q));
        return { topic: t, score };
    }).filter(r => r.score > 0).sort((a, b) => b.score - a.score);
}

const FOLLOW_UP = ["what next", "and", "aur", "also", "then", "why", "what about", "how about", "it", "that", "this", "more", "else"];

/**
 * Builds a reply.
 * @param {string} input   the user's message
 * @param {object} ctx     { vehicle, vehicles, bookings, recentDone, reminders, documents, tz, userName, lastTopic }
 * @returns {{ text: string, actions: object[], topic: string|null, category: string|null, vehicleType: string, suggestions?: string[] }}
 */
function generateReply(input, ctx = {}) {
    const q = normalize(input);
    const vehicle = pickVehicle(q, ctx);
    const last = ctx.lastTopic ? TOPIC_BY_ID[ctx.lastTopic] : null;
    const lastCat = (last && last.category) || ctx.lastCategory || null;
    // What "it" means in "how much will it cost?"
    const lastCostKey = last ? (last.costKey || { battery: "battery", jump_start: "battery", not_start: "battery", tyre: "tyres", brakes: "brakes", brake_fail: "brakes", ac: "ac", clutch: "clutch", steering: "alignment", oil: "oil", service_due: "oil", maintenance: "oil", overheat: "engine", smoke: "engine", warning_light: "engine", noise: "engine" }[last.id]
        || { battery: "battery", tyres: "tyres", oil: "oil", ac: "ac", engine: "engine" }[lastCat] || null) : null;
    const scored = scoreTopics(q);
    const mine = hasAny(q, "my", "mine", "i have") || (vehicle && vehicle !== ctx.vehicle);

    // Data topics get a nudge when the user talks about "my ..." / names their vehicle.
    scored.forEach(r => { if (r.topic.data && mine) r.score += 1.5; });
    scored.sort((a, b) => b.score - a.score);
    let best = scored[0];

    // "when was my battery changed?" / "how old are the tyres?" -> saved dates
    // "how much is a new battery?" is a cost question even though it mentions the battery.
    const costHit = scored.find(r => r.topic.id === "cost");
    if (costHit && best && best.topic.id !== "cost" && !best.topic.data && !["brake_fail", "fire", "accident"].includes(best.topic.id)) best = costHit;

    const partQ = DATA_FOLLOW_PARTS.find(p => p.terms.some(t => has(q, t)));
    const asksAge = hasAny(q, "when", "last", "changed", "replaced", "old", "age", "how old");
    const trouble = hasAny(q, "dead", "drain", "puncture", "flat", "noise", "squeak", "squeal", "grinding", "not start", "brake fail", "fail", "problem", "light", "cost", "how much",
        "mechanic", "garage", "workshop", "find", "book", "near", "shop", "change", "replace", "new");
    const followWord = FOLLOW_UP.some(w => has(q, w));
    if (partQ && !trouble && (asksAge || (last && last.data && followWord && q.trim().split(" ").length <= 6))) {
        if (!vehicle) return finish(noVehicle(), "summary", ctx, vehicle);
        return finish({ text: partHistory(vehicle, partQ.field, partQ.label, partQ.verb, partQ.interval, partQ.warn, ctx.tz), actions: [act.mechanics(partQ.category, `Get the ${partQ.label} checked`)] }, "summary", ctx, vehicle, partQ.category);
    }

    // Follow-ups: "how much will it cost?", "what should I do?", "and then?"
    if (last && (!best || best.score < 4)) {
        if (best && best.topic.id === "cost") {
            const key = lastCostKey;
            if (key) return finish(TOPIC_BY_ID.cost.answer({ ...ctx, lastCostKey: key }, q, vehicle, input), "cost", ctx, vehicle, last.category);
        }
        if ((!best && followWord) || (best && best.score < 3 && followWord)) {
            if (hasAny(q, "what next", "then", "more", "else") && lastCat) {
                return finish({ text: `If the problem is still there after those checks, it's best to have a mechanic look at it. Here are ${CATEGORY_TEXT[lastCat] ? `${CATEGORY_TEXT[lastCat]} ` : ""}specialists near you.`, actions: [act.mechanics(lastCat)] }, last.id, ctx, vehicle, lastCat);
            }
            if (!best) best = { topic: last, score: 1 };
        }
    }

    if (!best) return finish(fallback(q, ctx), null, ctx, vehicle);

    // Emergencies always win if they matched at all.
    const emergency = scored.find(r => ["brake_fail", "fire"].includes(r.topic.id));
    if (emergency) best = emergency;

    const reply = best.topic.answer({ ...ctx, lastCostKey }, q, vehicle, input);
    let category = best.topic.category;
    // "find a battery mechanic", "book an AC service": use the problem's category for the mechanic search.
    if (best.topic.id === "mechanic") {
        const other = scored.find(r => r.topic.category && r.topic.id !== "mechanic");
        category = (other && other.topic.category) || lastCat || null;
        if (category) {
            reply.actions = [act.mechanics(category)];
            reply.text = `Here are ${CATEGORY_TEXT[category] ? `${CATEGORY_TEXT[category]} ` : ""}mechanics near you. 🔧 Tap one to see services and prices, or book straight away.`;
        }
    }
    // If an emergency wasn't the main topic but the message sounds urgent, still offer SOS.
    if (best.topic.id !== "accident" && hasAny(q, "stuck", "stranded", "highway", "middle of the road", "raat", "night") && !reply.actions.some(a => a.type === "sos")) {
        reply.actions.push(act.sos());
    }
    return finish(reply, best.topic.id, ctx, vehicle, category);
}

function finish(reply, topic, ctx, vehicle, category = null) {
    return {
        text: reply.text,
        actions: (reply.actions || []).slice(0, 3),
        topic,
        category: category || null,
        vehicleType: vehicleKind(vehicle)
    };
}

function fallback(q, ctx) {
    // Suggest the closest topics instead of a dead end.
    const close = TOPICS.filter(t => t.example).map(t => {
        const words = Object.keys(t.terms || {}).flatMap(k => k.split(" "));
        const hits = words.filter(w => w.length > 3 && q.includes(w.slice(0, 4))).length;
        return { t, hits };
    }).filter(r => r.hits).sort((a, b) => b.hits - a.hits).slice(0, 3).map(r => r.t.example);
    const picks = close.length ? close : buildSuggestions(ctx).slice(0, 3).map(s => s.prompt);
    return {
        text: `I didn't quite get that. 🤔 Did you mean one of these?\n\n${picks.map(p => `• ${p}`).join("\n")}\n\nYou can also describe the problem in your own words, in English or Hinglish.`,
        actions: [],
        suggestions: picks
    };
}

/* =====================================================================
 * 8. Quick-question chips, based on the user's data
 * ===================================================================== */

function buildSuggestions(ctx = {}) {
    const out = [];
    const v = ctx.vehicle;
    if (v) {
        const ins = v.insurance ? daysUntil(v.insurance, ctx.tz) : null;
        if (ins !== null && ins <= 30) out.push({ icon: "fa-shield-halved", label: ins < 0 ? "Insurance expired" : `Insurance: ${ins}d left`, prompt: "Is my insurance about to expire?" });
        const s = nextService(v, ctx.tz);
        if (s.overdue) out.push({ icon: "fa-wrench", label: "Service overdue", prompt: "When is my next service due?" });
        const h = computeVehicleHealth(v, ctx.tz);
        if (h.overall < 60) out.push({ icon: "fa-heart-pulse", label: `Health ${h.overall}%`, prompt: "What's my vehicle health score?" });
    }
    if ((ctx.bookings || []).some(b => b.status === "TimeProposed")) out.push({ icon: "fa-clock-rotate-left", label: "New time suggested", prompt: "Do I have any upcoming bookings?" });
    else if ((ctx.bookings || []).length) out.push({ icon: "fa-calendar-check", label: "My bookings", prompt: "Do I have any upcoming bookings?" });
    if ((ctx.documents || []).some(d => d.expiry && daysUntil(d.expiry, ctx.tz) <= 30)) out.push({ icon: "fa-folder-open", label: "Documents expiring", prompt: "Are any of my documents expiring?" });
    const generic = [
        { icon: "fa-wrench", label: "Next service", prompt: "When is my next service due?" },
        { icon: "fa-car-battery", label: "Won't start", prompt: "My vehicle won't start, what should I check?" },
        { icon: "fa-screwdriver-wrench", label: "Find mechanic", prompt: "Find a mechanic near me" },
        { icon: "fa-bell", label: "Set a reminder", prompt: "Remind me to check tyre pressure next week" },
        { icon: "fa-heart-pulse", label: "Vehicle health", prompt: "What's my vehicle health score?" },
        { icon: "fa-gas-pump", label: "Better mileage", prompt: "How can I improve my mileage?" }
    ];
    generic.forEach(g => { if (out.length < 6 && !out.some(o => o.prompt === g.prompt)) out.push(g); });
    return out.slice(0, 6);
}

const WELCOME =
    "Hi! I'm **AutoNexus AI**, your vehicle assistant. 🚗\n\n" +
    "Ask me about a problem (\"car won't start\", \"brake se awaaz aa rahi hai\"), your **next service, insurance or bookings**, or say **\"find a mechanic near me\"**. I can also set reminders for you.";

module.exports = { generateReply, buildSuggestions, normalize, parseReminder, vehicleKind, act, WELCOME, CATEGORY_TEXT };
