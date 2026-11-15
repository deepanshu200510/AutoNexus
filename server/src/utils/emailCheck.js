/**
 * "Is this email real?" - the checks we can do BEFORE sending anything:
 *   1. format
 *   2. not a throwaway / disposable inbox service
 *   3. the domain actually has mail servers (DNS MX lookup)
 * The final proof is the 6-digit code we email (see authController).
 */
const dns = require("dns").promises;
const env = require("../config/env");

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;

// Common disposable-email providers (extend as needed).
const DISPOSABLE = new Set([
    "mailinator.com", "10minutemail.com", "10minutemail.net", "tempmail.com", "temp-mail.org", "tempmail.net",
    "guerrillamail.com", "guerrillamail.net", "guerrillamail.org", "sharklasers.com", "grr.la", "yopmail.com",
    "yopmail.net", "trashmail.com", "trashmail.net", "getnada.com", "nada.email", "dispostable.com",
    "maildrop.cc", "throwawaymail.com", "fakeinbox.com", "mintemail.com", "mohmal.com", "emailondeck.com",
    "tempinbox.com", "spambox.us", "mailnesia.com", "mailcatch.com", "moakt.com", "tempr.email",
    "discard.email", "burnermail.io", "33mail.com", "inboxkitten.com", "mail.tm", "emailfake.com",
    "fakemail.net", "temp-mail.io", "tmail.ws", "mytemp.email", "spam4.me", "anonaddy.me", "mailpoof.com",
    "linshiyouxiang.net", "tmpmail.org", "tmpmail.net", "guerrillamailblock.com", "byom.de", "trbvm.com",
    "cuvox.de", "dayrep.com", "einrot.com", "fleckens.hu", "gustr.com", "jourrapide.com", "rhyta.com",
    "superrito.com", "teleworm.us", "armyspy.com", "tempmailo.com", "minuteinbox.com", "emailtemporanea.net",
    "tempail.com", "luxusmail.org", "1secmail.com", "1secmail.net", "1secmail.org", "harakirimail.com"
]);

// Frequent typos of big providers -> suggestion
const TYPOS = {
    "gmial.com": "gmail.com", "gmai.com": "gmail.com", "gmal.com": "gmail.com", "gmaill.com": "gmail.com",
    "gamil.com": "gmail.com", "gnail.com": "gmail.com", "gmail.co": "gmail.com", "gmail.con": "gmail.com",
    "yaho.com": "yahoo.com", "yahooo.com": "yahoo.com", "hotmial.com": "hotmail.com", "hotmai.com": "hotmail.com",
    "outlok.com": "outlook.com", "outllok.com": "outlook.com", "iclod.com": "icloud.com"
};

const cache = new Map();

async function domainAcceptsMail(domain) {
    if (env.skipEmailDnsCheck) return true;
    if (cache.has(domain)) return cache.get(domain);

    let result;
    try {
        const records = await Promise.race([
            dns.resolveMx(domain),
            new Promise((_, reject) => setTimeout(() => reject(Object.assign(new Error("timeout"), { code: "ETIMEOUT" })), 5000))
        ]);
        result = Array.isArray(records) && records.some(r => r.exchange && r.exchange !== ".");
    } catch (err) {
        // Domain doesn't exist / has no mail servers -> definitely not real.
        if (["ENOTFOUND", "ENODATA", "ESERVFAIL", "NXDOMAIN"].includes(err.code)) result = false;
        // Network trouble on our side: don't block the user, the OTP still proves it.
        else return true;
    }
    cache.set(domain, result);
    return result;
}

/**
 * @returns {Promise<{ ok: boolean, reason?: string, email?: string }>}
 */
async function checkEmail(raw) {
    const email = String(raw || "").trim().toLowerCase();
    if (!EMAIL_RE.test(email) || email.length > 254) return { ok: false, reason: "Please enter a valid email address." };

    const domain = email.split("@")[1];
    if (TYPOS[domain]) return { ok: false, reason: `Did you mean ${email.split("@")[0]}@${TYPOS[domain]}?` };
    if (DISPOSABLE.has(domain)) return { ok: false, reason: "Temporary / disposable email addresses aren't allowed. Please use your real email." };
    if (!(await domainAcceptsMail(domain))) return { ok: false, reason: `"${domain}" can't receive email. Please check the address.` };

    return { ok: true, email };
}

module.exports = { checkEmail };
