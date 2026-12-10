/**
 * Adds a few APPROVED demo garages (with mechanic logins) around a city, so
 * the customer map isn't empty while you're developing or demoing.
 *
 *   npm run seed:demo                      -> around Chandigarh
 *   npm run seed:demo -- 28.6139 77.2090   -> around a lat/lng (e.g. Delhi)
 *
 * demo.garage1-6 are garages (6 also does doorstep); demo.garage7-8 are individual
 * mechanics who only come to the customer. Every demo password is  Demo@1234
 */
const mongoose = require("mongoose");
const env = require("../src/config/env");
const User = require("../src/models/User");
const Garage = require("../src/models/Garage");

const NAMES = ["AutoCare Motors", "Rapid Auto Service", "RoadFix Garage", "Prime Car Care", "City Auto Experts", "Highway Auto Hub", "Ravi Kumar", "Aman Doorstep Mechanic"];
// 1-5: garages (workshop only); 6: garage that also comes to you; 7-8: individual mechanics, doorstep only
const PROVIDER = i => (i <= 4 ? { offersWorkshop: true, offersDoorstep: false } : i === 5 ? { offersWorkshop: true, offersDoorstep: true, serviceRadiusKm: 10, doorstepFee: 199 } : { offersWorkshop: false, offersDoorstep: true, serviceRadiusKm: 12, doorstepFee: 149, capacity: 1 });
const SERVICES = [
    { name: "General Service", category: "oil", priceMin: 2500, priceMax: 4500, durationMins: 120 },
    { name: "Oil Change", category: "oil", priceMin: 900, priceMax: 1800, durationMins: 45 },
    { name: "Tyre Puncture Repair", category: "tyres", priceMin: 150, priceMax: 400, durationMins: 30 },
    { name: "Wheel Alignment", category: "tyres", priceMin: 500, priceMax: 900, durationMins: 45 },
    { name: "Battery Replacement", category: "battery", priceMin: 3500, priceMax: 7000, durationMins: 30 },
    { name: "AC Gas Refill", category: "ac", priceMin: 1500, priceMax: 2800, durationMins: 60 },
    { name: "Engine Diagnostics", category: "engine", priceMin: 500, priceMax: 1200, durationMins: 60 },
    { name: "Car Wash", category: "car_wash", priceMin: 300, priceMax: 700, durationMins: 45 },
    { name: "Brake Pad Replacement", category: "car_repair", priceMin: 1500, priceMax: 3000, durationMins: 60 }
];

async function main() {
    const lat = Number(process.argv[2]) || 30.7333;
    const lng = Number(process.argv[3]) || 76.7794;
    const city = process.argv[4] || "Chandigarh";
    await mongoose.connect(env.mongoUri);

    for (let i = 0; i < NAMES.length; i++) {
        const email = `demo.garage${i + 1}@autonexus.app`;
        let user = await User.findOne({ email });
        if (!user) {
            user = new User({ email, name: i >= 6 ? NAMES[i] : `${NAMES[i]} Owner`, role: "mechanic", phone: `98765${String(10000 + i).slice(-5)}`, emailVerified: true });
            await user.setPassword("Demo@1234");
            await user.save();
        }
        const angle = (i / NAMES.length) * Math.PI * 2;
        const km = 0.8 + i * 0.6;
        const services = i >= 6 ? SERVICES.filter(svc => ["oil", "tyres", "battery", "engine"].includes(svc.category)) : SERVICES.filter((_, idx) => (idx + i) % 3 !== 0);
        await Garage.findOneAndUpdate(
            { user: user._id },
            {
                $set: {
                    garageName: NAMES[i], ownerName: i >= 6 ? NAMES[i] : `${NAMES[i]} Owner`, phone: user.phone,
                    description: i >= 6 ? "Independent mechanic. I come to your home or office with my tools." : "Demo garage created by the seed script.", address: `Sector ${10 + i * 3}, ${city}`, city,
                    lat: lat + (km / 111) * Math.cos(angle), lng: lng + (km / (111 * Math.cos(lat * Math.PI / 180))) * Math.sin(angle),
                    approvalStatus: "approved", reviewedAt: new Date(), services, capacity: 2 + (i % 3),
                    availability: "open", acceptsSos: i % 2 === 0, experienceYears: 3 + i * 2, vehicleTypes: i >= 6 ? ["car", "bike"] : ["car"],
                    ...PROVIDER(i)
                },
                $setOnInsert: { workingHours: Garage.defaultHours(), submittedAt: new Date() }
            },
            { upsert: true, new: true, setDefaultsOnInsert: true }
        );
        console.log(`✓ ${NAMES[i]}  (${email} / Demo@1234)`);
    }
    await mongoose.disconnect();
}

main().catch(err => {
    console.error(err.message);
    process.exit(1);
});
