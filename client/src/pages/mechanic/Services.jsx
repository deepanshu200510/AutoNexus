import { useState } from "react";
import { PortalHeader } from "../../components/PortalLayout";
import Modal from "../../components/Modal";
import { api, emitDataChanged } from "../../api/client";
import { useToast } from "../../context/ToastContext";
import { useConfirm } from "../../context/ConfirmContext";
import { SERVICE_CATEGORIES } from "./GarageForm";
import { CATEGORY_LABELS, Empty, priceRange } from "./shared";
import { useGarage } from "./MechanicArea";

const EMPTY = { name: "", category: "car_repair", priceMin: "", priceMax: "", durationMins: 60, active: true };

function ServiceModal({ service, onClose, onSaved }) {
    const toast = useToast();
    const [form, setForm] = useState(service ? { ...service } : EMPTY);
    const [error, setError] = useState("");
    const [busy, setBusy] = useState(false);
    const set = key => e => setForm({ ...form, [key]: e.target.type === "checkbox" ? e.target.checked : e.target.value });

    const submit = async e => {
        e.preventDefault();
        if (Number(form.priceMax) && Number(form.priceMin) > Number(form.priceMax)) return setError("Max price can't be lower than min price.");
        setBusy(true);
        setError("");
        try {
            const body = { ...form, priceMin: Number(form.priceMin) || 0, priceMax: Number(form.priceMax) || 0, durationMins: Number(form.durationMins) || 60 };
            const data = service
                ? await api(`/mechanic/services/${service.id}`, { method: "PUT", body })
                : await api("/mechanic/services", { method: "POST", body });
            toast(service ? "Service updated." : "Service added.");
            onSaved(data.garage);
        } catch (err) {
            setError(err.message);
        } finally {
            setBusy(false);
        }
    };

    return (
        <Modal open onClose={onClose} contentClassName="pt-modal">
            <h2>{service ? "Edit service" : "Add a service"}</h2>
            <p className="pt-subtitle">Customers pick from these when they book. Duration is used to work out how many cars you can take at once.</p>
            <form onSubmit={submit} className="pt-stack">
                {error && <div className="pt-alert danger"><i className="fas fa-circle-exclamation" /><div>{error}</div></div>}
                <div className="pt-form-grid">
                    <label className="pt-field full"><span>Service name</span><input required maxLength={60} placeholder="e.g. Brake pad replacement" value={form.name} onChange={set("name")} /></label>
                    <label className="pt-field"><span>Category</span>
                        <select value={form.category} onChange={set("category")}>{SERVICE_CATEGORIES.map(([v, l]) => <option key={v} value={v}>{l}</option>)}</select>
                    </label>
                    <label className="pt-field"><span>Takes about</span>
                        <select value={form.durationMins} onChange={set("durationMins")}>
                            {[15, 30, 45, 60, 90, 120, 180, 240, 360, 480].map(m => <option key={m} value={m}>{m < 60 ? `${m} min` : `${m / 60} h${m % 60 ? " 30 min" : ""}`}</option>)}
                        </select>
                    </label>
                    <label className="pt-field"><span>Min price (₹)</span><input type="number" min="0" value={form.priceMin} onChange={set("priceMin")} /></label>
                    <label className="pt-field"><span>Max price (₹)</span><input type="number" min="0" value={form.priceMax} onChange={set("priceMax")} /></label>
                </div>
                <label className="pt-switch">
                    <input type="checkbox" checked={Boolean(form.active)} onChange={set("active")} />
                    <span className="track" /><span>Available for booking</span>
                </label>
                <div className="pt-modal-actions">
                    <button type="button" className="pt-btn ghost" onClick={onClose}>Cancel</button>
                    <button type="submit" className="pt-btn primary" disabled={busy}><i className="fas fa-check" /> {busy ? "Saving…" : "Save service"}</button>
                </div>
            </form>
        </Modal>
    );
}

export default function Services() {
    const { garage, setGarage } = useGarage();
    const toast = useToast();
    const confirm = useConfirm();
    const [editing, setEditing] = useState(null); // null | {} | service

    const saved = g => {
        setGarage(g);
        setEditing(null);
        emitDataChanged();
    };

    const toggle = async s => {
        try {
            const data = await api(`/mechanic/services/${s.id}`, { method: "PUT", body: { ...s, active: !s.active } });
            setGarage(data.garage);
        } catch (err) {
            toast(err.message, true);
        }
    };

    const remove = async s => {
        if (!(await confirm({ title: `Delete "${s.name}"?`, message: "Existing bookings keep their details. Customers just can't book this service any more.", confirmText: "Delete", danger: true }))) return;
        try {
            const data = await api(`/mechanic/services/${s.id}`, { method: "DELETE" });
            setGarage(data.garage);
            toast("Service deleted.");
        } catch (err) {
            toast(err.message, true);
        }
    };

    return (
        <>
            <PortalHeader eyebrow="Your garage" title="Services" subtitle="What you offer, typical prices and how long each job takes.">
                <button type="button" className="pt-btn primary" onClick={() => setEditing({})}><i className="fas fa-plus" /> Add service</button>
            </PortalHeader>
            {garage.services.length ? (
                <div className="pt-card pt-table-wrap">
                    <table className="pt-table">
                        <thead><tr><th>Service</th><th>Category</th><th>Price</th><th>Duration</th><th>Bookable</th><th /></tr></thead>
                        <tbody>
                            {garage.services.map(s => (
                                <tr key={s.id}>
                                    <td><strong>{s.name}</strong></td>
                                    <td>{CATEGORY_LABELS[s.category] || s.category}</td>
                                    <td>{priceRange(s.priceMin, s.priceMax)}</td>
                                    <td>{s.durationMins} min</td>
                                    <td>
                                        <label className="pt-switch" title={s.active ? "Customers can book this" : "Hidden from customers"}>
                                            <input type="checkbox" checked={s.active} onChange={() => toggle(s)} aria-label={`${s.name} bookable`} />
                                            <span className="track" />
                                        </label>
                                    </td>
                                    <td className="pt-row">
                                        <button type="button" className="pt-btn sm ghost" aria-label={`Edit ${s.name}`} onClick={() => setEditing(s)}><i className="fas fa-pen" /></button>
                                        <button type="button" className="pt-btn sm danger" aria-label={`Delete ${s.name}`} onClick={() => remove(s)}><i className="fas fa-trash" /></button>
                                    </td>
                                </tr>
                            ))}
                        </tbody>
                    </table>
                </div>
            ) : (
                <Empty icon="fa-screwdriver-wrench" title="No services yet">
                    Add at least one service so customers can book you.
                    <div className="mt-1"><button type="button" className="pt-btn primary" onClick={() => setEditing({})}><i className="fas fa-plus" /> Add your first service</button></div>
                </Empty>
            )}
            {editing && <ServiceModal service={editing.id ? editing : null} onClose={() => setEditing(null)} onSaved={saved} />}
        </>
    );
}
