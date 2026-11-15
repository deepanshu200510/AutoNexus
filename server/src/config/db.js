const mongoose = require("mongoose");
const env = require("./env");

async function connectDB() {
    mongoose.set("strictQuery", true);

    mongoose.connection.on("disconnected", () => console.warn("[db] MongoDB disconnected"));
    mongoose.connection.on("reconnected", () => console.log("[db] MongoDB reconnected"));

    await mongoose.connect(env.mongoUri, { serverSelectionTimeoutMS: 10000 });
    console.log(`[db] Connected to MongoDB (${mongoose.connection.name})`);
}

module.exports = connectDB;
