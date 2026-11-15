import { useEffect, useState } from "react";
import { todayISO } from "../lib/format";

export const EMPTY_VEHICLE = {
    name: "", number: "", fuel: "Petrol", insurance: "", mileage: "",
    lastServiceDate: "", lastServiceMileage: "", tyresChangedDate: "", brakesChangedDate: "", batteryChangedDate: ""
};

export function vehicleToForm(vehicle) {
    if (!vehicle) return { ...EMPTY_VEHICLE };
    const out = {};
    Object.keys(EMPTY_VEHICLE).forEach(key => {
        const value = vehicle[key];
        out[key] = value === null || value === undefined ? "" : String(value);
    });
    return out;
}

// Client-side checks (the server validates again).
export function validateVehicle(form) {
    if (!form.name.trim()) return "Please enter the vehicle model.";
    if (!form.number.trim()) return "Please enter the registration number.";
    if (!form.insurance) return "Please enter the insurance expiry date.";
    if (form.mileage === "" || Number(form.mileage) < 0) return "Please enter the current mileage.";
    if (form.lastServiceMileage !== "" && Number(form.lastServiceMileage) > Number(form.mileage)) {
        return "Mileage at last service can't be more than the current mileage.";
    }
    const today = todayISO();
    const past = [["lastServiceDate", "Last service date"], ["tyresChangedDate", "Tyres changed date"], ["brakesChangedDate", "Brakes changed date"], ["batteryChangedDate", "Battery changed date"]];
    for (const [key, label] of past) {
        if (form[key] && form[key] > today) return `${label} can't be in the future.`;
    }
    return null;
}

export function formToPayload(form) {
    return {
        ...form,
        name: form.name.trim(),
        number: form.number.trim().toUpperCase(),
        mileage: Number(form.mileage) || 0,
        lastServiceMileage: form.lastServiceMileage === "" ? null : Number(form.lastServiceMileage)
    };
}

/**
 * The "Add / Edit vehicle" form. `variant` picks the markup of the page it
 * sits on ("dashboard" = plain labels, "garage" = My Vehicles with icons).
 */
export default function VehicleForm({ initial, onSubmit, variant = "garage", busy = false, error = "" }) {
    const [form, setForm] = useState(() => vehicleToForm(initial));
    useEffect(() => setForm(vehicleToForm(initial)), [initial]);

    const set = key => event => setForm(prev => ({ ...prev, [key]: event.target.value }));
    const today = todayISO();
    const submit = event => {
        event.preventDefault();
        onSubmit(form);
    };

    const fuel = (
        <select id="fuelType" value={form.fuel} onChange={set("fuel")}>
            <option>Petrol</option>
            <option>Diesel</option>
            <option>Electric</option>
            <option>CNG</option>
        </select>
    );

    const healthRows = (
        <>
            <div className="form-row">
                <label>Engine — Last Service Date<input id="lastServiceDate" type="date" max={today} value={form.lastServiceDate} onChange={set("lastServiceDate")} /></label>
                <label>Engine — Mileage at Last Service<input id="lastServiceMileage" type="number" min="0" placeholder="e.g. 20000" value={form.lastServiceMileage} onChange={set("lastServiceMileage")} /></label>
            </div>
            <div className="form-row">
                <label>Tyres — Last Changed<input id="tyresChangedDate" type="date" max={today} value={form.tyresChangedDate} onChange={set("tyresChangedDate")} /></label>
                <label>Brakes — Last Changed<input id="brakesChangedDate" type="date" max={today} value={form.brakesChangedDate} onChange={set("brakesChangedDate")} /></label>
            </div>
        </>
    );

    if (variant === "dashboard") {
        return (
            <form id="vehicleForm" onSubmit={submit}>
                {error && <div className="an-form-message an-error" role="alert">{error}</div>}
                <label>Vehicle Model<input id="vehicleName" type="text" placeholder="e.g. Hyundai Creta" required maxLength={80} value={form.name} onChange={set("name")} /></label>
                <label>Registration Number<input id="vehicleNumber" type="text" placeholder="e.g. PB65 AB 1234" required maxLength={20} value={form.number} onChange={set("number")} /></label>
                <div className="form-row">
                    <label>Fuel Type{fuel}</label>
                    <label>Insurance Expiry<input id="insuranceDate" type="date" required value={form.insurance} onChange={set("insurance")} /></label>
                </div>
                <label>Current Mileage (km)<input id="vehicleMileage" type="number" min="0" placeholder="e.g. 24500" required value={form.mileage} onChange={set("mileage")} /></label>
                <p className="section-label" style={{ display: "block", margin: "14px 0 8px" }}>VEHICLE HEALTH DETAILS</p>
                {healthRows}
                <label>Battery — Last Changed<input id="batteryChangedDate" type="date" max={today} value={form.batteryChangedDate} onChange={set("batteryChangedDate")} /></label>
                <button className="primary-btn" type="submit" disabled={busy}>{busy ? "Saving..." : "Save Vehicle"}</button>
            </form>
        );
    }

    return (
        <form id="vehicleForm" onSubmit={submit}>
            {error && <div className="an-form-message an-error" role="alert">{error}</div>}
            <label>Vehicle Model
                <div className="input-wrap"><i className="fas fa-car" />
                    <input id="vehicleName" type="text" placeholder="e.g. Hyundai Creta" required maxLength={80} value={form.name} onChange={set("name")} />
                </div>
            </label>
            <label>Registration Number
                <div className="input-wrap"><i className="fas fa-id-card" />
                    <input id="vehicleNumber" type="text" placeholder="e.g. PB65 AB 1234" required maxLength={20} value={form.number} onChange={set("number")} />
                </div>
            </label>
            <div className="form-row">
                <label>Fuel Type{fuel}</label>
                <label>Insurance Expiry<input id="insuranceDate" type="date" required value={form.insurance} onChange={set("insurance")} /></label>
            </div>
            <label>Current Mileage
                <div className="input-wrap"><i className="fas fa-gauge-high" />
                    <input id="mileage" type="number" min="0" placeholder="e.g. 24500" required value={form.mileage} onChange={set("mileage")} />
                </div>
            </label>
            <p className="section-label" style={{ display: "block", margin: "6px 0 14px" }}>VEHICLE HEALTH DETAILS</p>
            {healthRows}
            <label>Battery — Last Changed
                <div className="input-wrap"><i className="fas fa-car-battery" />
                    <input id="batteryChangedDate" type="date" max={today} value={form.batteryChangedDate} onChange={set("batteryChangedDate")} />
                </div>
            </label>
            <button className="save-btn" type="submit" disabled={busy}>{busy ? "Saving..." : "Save Vehicle"}</button>
        </form>
    );
}
