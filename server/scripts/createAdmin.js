/**
 * Creates (or resets) the admin account. Admins can't sign up publicly.
 *
 *   npm run create-admin -- admin@example.com "Strong@Pass1" "Admin Name"
 * or set ADMIN_EMAIL / ADMIN_PASSWORD / ADMIN_NAME in server/.env and run:
 *   npm run create-admin
 */
const mongoose = require("mongoose");
const env = require("../src/config/env");
const User = require("../src/models/User");

async function main() {
    const [, , argEmail, argPassword, argName] = process.argv;
    const email = String(argEmail || process.env.ADMIN_EMAIL || "").trim().toLowerCase();
    const password = argPassword || process.env.ADMIN_PASSWORD || "";
    const name = argName || process.env.ADMIN_NAME || "AutoNexus Admin";

    if (!email || !password) {
        console.error('Usage: npm run create-admin -- admin@example.com "Strong@Pass1" "Admin Name"');
        process.exit(1);
    }
    if (!User.isStrongPassword(password)) {
        console.error("Password must be at least 8 characters and include a letter and a number.");
        process.exit(1);
    }

    await mongoose.connect(env.mongoUri);
    let user = await User.findOne({ email }).select("+passwordHash +tokenVersion");
    if (user && user.role !== "admin") {
        console.error(`${email} already belongs to a ${user.role} account. Use a different email for the admin.`);
        process.exit(1);
    }
    if (!user) user = new User({ email });
    user.set({ name, role: "admin", emailVerified: true, unverifiedExpiresAt: null, status: "active" });
    await user.setPassword(password);
    user.tokenVersion = (user.tokenVersion || 0) + 1;
    await user.save();
    console.log(`Admin ready: ${email}  (sign in at /login)`);
    await mongoose.disconnect();
}

main().catch(err => {
    console.error(err.message);
    process.exit(1);
});
