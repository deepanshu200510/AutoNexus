/**
 * Sends email through Gmail (Nodemailer + a Gmail App Password).
 *
 * If GMAIL_USER / GMAIL_APP_PASSWORD aren't set, emails are printed in the
 * server console instead - so OTP codes and reset links still work while
 * developing without any email setup.
 */
const nodemailer = require("nodemailer");
const env = require("../config/env");

let transporter = null;
const enabled = Boolean(env.gmailUser && env.gmailAppPassword);

if (enabled) {
    transporter = nodemailer.createTransport({
        service: "gmail",
        auth: { user: env.gmailUser, pass: env.gmailAppPassword }
    });
} else {
    console.warn("[mail] GMAIL_USER / GMAIL_APP_PASSWORD not set - emails will be printed in this console.");
}

// Keeps the last few emails in memory (development only) so tests can read OTPs.
const outbox = [];

function escapeHtml(text) {
    return String(text ?? "").replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#039;" }[c]));
}

function layout({ title, intro, highlight, button, outro }) {
    return `<!doctype html><html><body style="margin:0;background:#f4f1ea;font-family:Arial,Helvetica,sans-serif;color:#1c1a16">
<table width="100%" cellpadding="0" cellspacing="0" style="padding:32px 12px"><tr><td align="center">
<table width="100%" cellpadding="0" cellspacing="0" style="max-width:520px;background:#ffffff;border-radius:14px;overflow:hidden;border:1px solid #e7dfcf">
<tr><td style="background:#0B1220;padding:20px 28px;color:#C8A96A;font-weight:bold;font-size:20px;letter-spacing:1px">AutoNexus</td></tr>
<tr><td style="padding:28px">
<h1 style="margin:0 0 14px;font-size:20px">${escapeHtml(title)}</h1>
<p style="margin:0 0 18px;line-height:1.6;color:#4a4438">${intro}</p>
${highlight ? `<div style="margin:0 0 18px;padding:16px;border-radius:10px;background:#faf7f0;border:1px solid #eadfc8;text-align:center;font-size:30px;font-weight:bold;letter-spacing:8px;color:#8B6B2E">${escapeHtml(highlight)}</div>` : ""}
${button ? `<p style="margin:0 0 18px;text-align:center"><a href="${escapeHtml(button.url)}" style="display:inline-block;padding:12px 22px;border-radius:10px;background:#C8A96A;color:#111;text-decoration:none;font-weight:bold">${escapeHtml(button.label)}</a></p>` : ""}
${outro ? `<p style="margin:0;line-height:1.6;color:#736a5c;font-size:13px">${outro}</p>` : ""}
</td></tr></table>
<p style="color:#9a9184;font-size:12px;margin-top:14px">You received this because of activity on your AutoNexus account.</p>
</td></tr></table></body></html>`;
}

async function sendMail({ to, subject, html, text }) {
    const message = {
        from: env.mailFrom || (env.gmailUser ? `AutoNexus <${env.gmailUser}>` : "AutoNexus <no-reply@autonexus.local>"),
        to,
        subject,
        html,
        text
    };

    if (env.nodeEnv !== "production") {
        outbox.push({ ...message, at: new Date() });
        if (outbox.length > 50) outbox.shift();
    }

    if (!enabled) {
        console.log(`\n[mail] ---- To: ${to} | ${subject}\n${text}\n[mail] ----\n`);
        return { logged: true };
    }
    try {
        await transporter.sendMail(message);
        return { sent: true };
    } catch (err) {
        console.error(`[mail] Failed to send "${subject}" to ${to}: ${err.message}`);
        throw err;
    }
}

// Fire-and-forget version for notifications that must never break a request.
function sendMailQuietly(options) {
    sendMail(options).catch(() => {});
}

const templates = {
    verifyEmail(name, code) {
        return {
            subject: `${code} is your AutoNexus verification code`,
            html: layout({
                title: "Verify your email",
                intro: `Hi ${escapeHtml(name || "there")}, use this code to confirm your email address. It expires in 10 minutes.`,
                highlight: code,
                outro: "If you didn't create an AutoNexus account, you can ignore this email."
            }),
            text: `Your AutoNexus verification code is ${code}. It expires in 10 minutes.`
        };
    },
    resetPassword(name, url) {
        return {
            subject: "Reset your AutoNexus password",
            html: layout({
                title: "Reset your password",
                intro: `Hi ${escapeHtml(name || "there")}, we got a request to reset your password. This link works once and expires in 15 minutes.`,
                button: { label: "Choose a new password", url },
                outro: "If you didn't ask for this, ignore this email - your password won't change."
            }),
            text: `Reset your AutoNexus password (valid 15 minutes): ${url}`
        };
    },
    generic(name, title, body, button) {
        return {
            subject: title,
            html: layout({ title, intro: `Hi ${escapeHtml(name || "there")}, ${escapeHtml(body)}`, button }),
            text: `${title}\n\n${body}${button ? `\n\n${button.label}: ${button.url}` : ""}`
        };
    }
};

module.exports = { sendMail, sendMailQuietly, templates, outbox, mailEnabled: enabled };
