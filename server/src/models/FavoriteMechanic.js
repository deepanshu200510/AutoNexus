const mongoose = require("mongoose");
const toJSON = require("./plugins/toJSON");

const favoriteSchema = new mongoose.Schema(
    {
        user: { type: mongoose.Schema.Types.ObjectId, ref: "User", required: true, index: true },
        mechanicId: { type: String, required: true },
        name: { type: String, required: true, trim: true },
        lat: { type: Number, required: true },
        lng: { type: Number, required: true },
        address: { type: String, default: "" },
        phone: { type: String, default: "" },
        rating: { type: Number, default: null },
        services: { type: [String], default: [] }
    },
    { timestamps: true }
);

favoriteSchema.index({ user: 1, mechanicId: 1 }, { unique: true });
favoriteSchema.plugin(toJSON);

module.exports = mongoose.model("FavoriteMechanic", favoriteSchema);
