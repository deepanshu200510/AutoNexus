import { useMemo, useState } from "react";
import { useNavigate } from "react-router-dom";
import { StatusBadge } from "../components/PortalLayout";
import usePageStyles from "../hooks/usePageStyles";
import vehiclesCss from "../styles/pages/vehicles.css?inline";
import useApiData from "../hooks/useApiData";
import Modal from "../components/Modal";
import VehicleForm, { formToPayload, validateVehicle } from "../components/VehicleForm";
import { NotificationBell, ProfileShortcut } from "../components/TopbarActions";
import { api, emitDataChanged } from "../api/client";
import { useToast } from "../context/ToastContext";
import { useConfirm } from "../context/ConfirmContext";
import { daysRemaining, daysUntil, formatDate, formatKm, formatMoney, getActiveVehicle, healthLabel } from "../lib/format";

const FINISHED = ["Completed", "Rejected", "Expired", "Cancelled"];
// Bookings made for this vehicle (by id; older bookings without an id match on the name).
const historyFor = (v, bookings) => bookings.filter(b => (b.vehicle ? b.vehicle === v.id : b.vehicleName && b.vehicleName.startsWith(v.name)));

function ServiceHistory({ vehicle, bookings, onOpen }) {
    const navigate = useNavigate();
    const list = historyFor(vehicle, bookings);
    const done = list.filter(b => b.status === "Completed");
    const upcoming = list.filter(b => !FINISHED.includes(b.status));
    const shown = [...upcoming, ...done, ...list.filter(b => FINISHED.includes(b.status) && b.status !== "Completed")];
    return (
        <>
            <h3 className="vehicle-detail-health-title">Service History</h3>
            <div className="an-vh-summary">
                <span><strong>{done.length}</strong> service{done.length === 1 ? "" : "s"} done</span>
                <span><strong>{formatMoney(done.reduce((s, b) => s + (b.amount || 0), 0))}</strong> spent</span>
                <span><strong>{upcoming.length}</strong> upcoming</span>
            </div>
            {shown.length ? (
                <ul className="an-vh-list">
                    {shown.map(b => (
                        <li key={b.id}>
                            <button type="button" onClick={() => { onOpen(); navigate("/bookings", { state: { openBooking: b.id } }); }}>
                                <span className="an-vh-date">{formatDate(b.confirmedDate || b.date)}</span>
                                <span className="an-vh-main"><strong>{b.service}</strong><small>{b.mechanic}{b.status === "Completed" && b.finalNotes ? ` · ${b.finalNotes}` : ""}</small></span>
                                <span className="an-vh-side">{b.status === "Completed" && <b>{formatMoney(b.amount)}</b>}<StatusBadge status={b.status} /></span>
                            </button>
                        </li>
                    ))}
                </ul>
            ) : (
                <p className="an-vh-empty">No services booked for this vehicle yet. <button type="button" className="an-link" onClick={() => { onOpen(); navigate("/mechanics"); }}>Find a mechanic</button></p>
            )}
        </>
    );
}

function VehicleDetails({ vehicle, bookings, onClose }) {
    const h = vehicle.health;
    const rows = [
        ["Fuel Type", vehicle.fuel || "—"],
        ["Current Mileage", formatKm(vehicle.mileage)],
        ["Insurance Expiry", formatDate(vehicle.insurance)],
        ["Vehicle Status", vehicle.active ? "Active Vehicle" : "Not Active"],
        ["Last Service", formatDate(vehicle.lastServiceDate)],
        ["Service Mileage", vehicle.lastServiceMileage !== null && vehicle.lastServiceMileage !== undefined ? formatKm(vehicle.lastServiceMileage) : "Not specified"],
        ["Tyres Changed", formatDate(vehicle.tyresChangedDate)],
        ["Brakes Changed", formatDate(vehicle.brakesChangedDate)],
        ["Battery Changed", formatDate(vehicle.batteryChangedDate)],
        ["Overall Health", `${h.overall}% • ${healthLabel(h.overall)}`]
    ];
    return (
        <Modal open onClose={onClose} id="vehicleDetailsModal" contentClassName="modal-content vehicle-details-modal">
            <span className="section-label">VEHICLE DETAILS</span>
            <h2>{vehicle.name}</h2>
            <p className="modal-subtitle">{vehicle.number || "Registration unavailable"}</p>
            <ServiceHistory vehicle={vehicle} bookings={bookings} onOpen={onClose} />
            <h3 className="vehicle-detail-health-title">Details</h3>
            <div className="vehicle-detail-grid">
                {rows.map(([label, value]) => <div key={label}><span>{label}</span><strong>{value}</strong></div>)}
            </div>
            <h3 className="vehicle-detail-health-title">Health Breakdown</h3>
            <div className="vehicle-detail-health">
                {[["Engine", h.engine], ["Tyres", h.tyre], ["Brakes", h.brake], ["Battery", h.battery]].map(([label, value]) => (
                    <div key={label}><span>{label}</span><b>{value}%</b><i><em style={{ width: `${value}%` }} /></i></div>
                ))}
            </div>
        </Modal>
    );
}

export default function Vehicles() {
    usePageStyles(vehiclesCss);
    const toast = useToast();
    const confirm = useConfirm();
    const { data: vehicleData, loading } = useApiData("/vehicles", { initial: { vehicles: [] } });
    const { data: reminderData } = useApiData("/reminders", { initial: { reminders: [] } });
    const { data: bookingData } = useApiData("/bookings", { initial: { bookings: [] } });
    const bookings = (bookingData && bookingData.bookings) || [];
    const vehicles = (vehicleData && vehicleData.vehicles) || [];
    const reminders = (reminderData && reminderData.reminders) || [];

    const [query, setQuery] = useState("");
    const [fuel, setFuel] = useState("all");
    const [editing, setEditing] = useState(null); // null = closed, {} = new, vehicle = edit
    const [viewing, setViewing] = useState(null);
    const [formError, setFormError] = useState("");
    const [saving, setSaving] = useState(false);

    const filtered = useMemo(() => {
        const q = query.trim().toLowerCase();
        return vehicles.filter(v =>
            (String(v.name || "").toLowerCase().includes(q) || String(v.number || "").toLowerCase().includes(q)) &&
            (fuel === "all" || v.fuel === fuel));
    }, [vehicles, query, fuel]);

    const active = getActiveVehicle(vehicles);
    // "Fuel Vehicles" = non-electric (petrol, diesel, CNG), as before.
    const fuelCount = vehicles.filter(v => v.fuel !== "Electric").length;
    // Insurance expiring within 30 days (already-expired ones count too).
    const renewalCount = vehicles.filter(v => daysRemaining(v.insurance) <= 30).length;

    const upcomingReminders = reminders
        .filter(r => !r.completed)
        .sort((a, b) => String(a.date).localeCompare(String(b.date)))
        .slice(0, 5);

    const openNew = () => { setFormError(""); setEditing({}); };
    const openEdit = vehicle => { setFormError(""); setEditing(vehicle); };

    const save = async form => {
        const problem = validateVehicle(form);
        if (problem) return setFormError(problem);
        setSaving(true);
        setFormError("");
        try {
            if (editing && editing.id) {
                await api(`/vehicles/${editing.id}`, { method: "PUT", body: formToPayload(form) });
                toast("Vehicle updated.");
            } else {
                await api("/vehicles", { method: "POST", body: formToPayload(form) });
                toast("Vehicle added successfully.");
            }
            setEditing(null);
            emitDataChanged();
        } catch (err) {
            setFormError(err.message);
        } finally {
            setSaving(false);
        }
    };

    const setActive = async vehicle => {
        try {
            await api(`/vehicles/${vehicle.id}/activate`, { method: "PATCH" });
            emitDataChanged();
        } catch (err) {
            toast(err.message, true);
        }
    };

    const remove = async vehicle => {
        if (!(await confirm({ title: `Remove ${vehicle.name}?`, message: "Its health data goes too. Bookings and documents stay in your history.", confirmText: "Remove", danger: true }))) return;
        try {
            await api(`/vehicles/${vehicle.id}`, { method: "DELETE" });
            toast("Vehicle removed.");
            emitDataChanged();
        } catch (err) {
            toast(err.message, true);
        }
    };

    const h = active ? active.health : null;

    return (
        <>
            <main className="dashboard">
                <header className="topbar">
                    <div className="welcome">
                        <span className="eyebrow">VEHICLE GARAGE</span>
                        <h1>My Vehicles</h1>
                        <p>Manage your vehicles, service details and important information in one place.</p>
                    </div>
                    <div className="top-right">
                        <NotificationBell />
                        <ProfileShortcut />
                    </div>
                </header>

                {/* These used to show hard-coded "2 / 2 / 1" until the script ran. */}
                <section className="overview">
                    <div className="overview-card">
                        <div className="overview-icon"><i className="fas fa-car" /></div>
                        <div><strong id="vehicleCount">{vehicles.length}</strong><span>Total Vehicles</span></div>
                    </div>
                    <div className="overview-card">
                        <div className="overview-icon"><i className="fas fa-gas-pump" /></div>
                        <div><strong id="fuelCount">{fuelCount}</strong><span>Fuel Vehicles</span></div>
                    </div>
                    <div className="overview-card">
                        <div className="overview-icon"><i className="fas fa-calendar-check" /></div>
                        <div><strong id="renewalCount">{renewalCount}</strong><span>Upcoming Renewal</span></div>
                    </div>
                    <div className="overview-card">
                        <div className="overview-icon"><i className="fas fa-wrench" /></div>
                        <div><strong id="garageHealthStat">{h ? `${h.overall}%` : "--%"}</strong><span>Garage Health</span></div>
                    </div>
                </section>

                <section className="page-heading">
                    <div>
                        <span className="section-label">YOUR GARAGE</span>
                        <h2>All Vehicles</h2>
                    </div>
                    <button className="primary-btn" id="addVehicleBtn" type="button" onClick={openNew}>
                        <i className="fas fa-plus" /> Add Vehicle
                    </button>
                </section>

                <div className="vehicle-toolbar">
                    <div className="vehicle-search">
                        <i className="fas fa-search" />
                        <input id="vehicleSearch" type="text" placeholder="Search by model or registration number..." value={query} onChange={e => setQuery(e.target.value)} />
                    </div>
                    <select id="fuelFilter" value={fuel} onChange={e => setFuel(e.target.value)} aria-label="Filter by fuel type">
                        <option value="all">All Fuel Types</option>
                        <option value="Petrol">Petrol</option>
                        <option value="Diesel">Diesel</option>
                        <option value="Electric">Electric</option>
                        <option value="CNG">CNG</option>
                    </select>
                </div>

                <section id="vehicleContainer" className="vehicle-grid">
                    {!filtered.length ? (
                        <div className="empty-state">
                            <i className="fas fa-car-side" style={{ fontSize: "2rem", marginBottom: 12 }} />
                            <h3>{loading ? "Loading your garage..." : vehicles.length ? "No vehicles match your search" : "No vehicles found"}</h3>
                            <p>{vehicles.length ? "Try a different search or fuel type." : "Add a vehicle to your AutoNexus garage."}</p>
                        </div>
                    ) : filtered.map(v => {
                        const isActive = Boolean(v.active);
                        const insuranceDays = daysUntil(v.insurance);
                        const history = historyFor(v, bookings);
                        const lastDone = history.find(b => b.status === "Completed");
                        const next = history.filter(b => !FINISHED.includes(b.status)).sort((a, b) => (a.confirmedDate || a.date).localeCompare(b.confirmedDate || b.date))[0];
                        return (
                            <article className="vehicle-card" key={v.id}>
                                <div className="vehicle-top">
                                    <div className="vehicle-icon"><i className="fas fa-car-side" /></div>
                                    <span className={`status ${isActive ? "active" : "inactive"}`}>{isActive ? "Active" : "Not Active"}</span>
                                </div>
                                <h3>{v.name || "Vehicle"}</h3>
                                <div className="registration">{v.number || "—"}</div>
                                <div className="vehicle-meta">
                                    <div className="meta-box"><span>Fuel Type</span><strong>{v.fuel || "—"}</strong></div>
                                    <div className="meta-box"><span>Mileage</span><strong>{formatKm(v.mileage)}</strong></div>
                                    <div className="meta-box">
                                        <span>Insurance</span>
                                        <strong style={insuranceDays !== null && insuranceDays < 0 ? { color: "var(--danger)" } : undefined}>
                                            {formatDate(v.insurance)}{insuranceDays !== null && insuranceDays < 0 ? " (expired)" : ""}
                                        </strong>
                                    </div>
                                    <div className="meta-box"><span>Health</span><strong>{v.health.overall}% • {healthLabel(v.health.overall)}</strong></div>
                                </div>
                                <button type="button" className="an-vh-strip" onClick={() => setViewing(v)} title="See service history">
                                    <i className="fas fa-clock-rotate-left" />
                                    <span>
                                        {next ? <><strong>Booked:</strong> {next.service} · {formatDate(next.confirmedDate || next.date)}</>
                                            : lastDone ? <><strong>Last service:</strong> {lastDone.service} at {lastDone.mechanic} · {formatDate(lastDone.confirmedDate || lastDone.date)}</>
                                                : <>No services booked yet</>}
                                    </span>
                                    <em>{history.filter(b => b.status === "Completed").length} done</em>
                                </button>
                                <div className="vehicle-actions">
                                    <button type="button" onClick={() => setViewing(v)}><i className="fas fa-clock-rotate-left" /> History</button>
                                    <button type="button" onClick={() => openEdit(v)}><i className="fas fa-pen" /> Edit</button>
                                    <button type="button" className={`set-active ${isActive ? "is-active" : ""}`} onClick={() => setActive(v)} disabled={isActive}>
                                        <i className="fas fa-star" /> {isActive ? "Active" : "Set Active"}
                                    </button>
                                    <button type="button" className="delete" aria-label={`Delete ${v.name}`} onClick={() => remove(v)}><i className="fas fa-trash" /></button>
                                </div>
                            </article>
                        );
                    })}
                </section>

                <section className="bottom-grid">
                    <div className="panel">
                        <div className="panel-header">
                            <div>
                                <span className="section-label">UPCOMING</span>
                                <h2>Vehicle Reminders</h2>
                            </div>
                            <i className="fas fa-calendar-days" />
                        </div>
                        <div id="vehicleReminders">
                            {upcomingReminders.length ? upcomingReminders.map(r => {
                                const d = daysRemaining(r.date);
                                const cls = d < 0 ? "danger" : d <= 7 ? "warning" : "normal";
                                return (
                                    <div className="reminder" key={r.id}>
                                        <div className="reminder-icon reminder-type"><i className="fas fa-calendar-check" /></div>
                                        <div>
                                            <strong>{r.title || "Reminder"}</strong>
                                            <p>{r.category || "Vehicle"} • {r.vehicleName || "—"} • {formatDate(r.date)}</p>
                                        </div>
                                        <span className={cls}>{d < 0 ? "Overdue" : d === 0 ? "Today" : `${d}d left`}</span>
                                    </div>
                                );
                            }) : (
                                <div className="reminder" style={{ borderTop: "none" }}>
                                    <div className="reminder-icon reminder-type"><i className="fas fa-circle-check" /></div>
                                    <div><strong>No upcoming reminders</strong><p>You&apos;re all caught up.</p></div>
                                </div>
                            )}
                        </div>
                    </div>

                    <div className="panel health-panel">
                        <div className="panel-header">
                            <div>
                                <span className="section-label">VEHICLE STATUS</span>
                                <h2>Active Vehicle Health</h2>
                            </div>
                            <i className="fas fa-heart-pulse" />
                        </div>
                        <div className="health-score">
                            <div className="score-ring">
                                <strong id="healthRingScore">{h ? `${h.overall}%` : "--%"}</strong>
                                <span id="healthRingLabel">{h ? healthLabel(h.overall) : "--"}</span>
                            </div>
                            <div className="health-copy">
                                <p id="healthActiveVehicleName">{active ? `${active.name} • ${active.number}` : "No active vehicle"}</p>
                                <small id="healthCopyNote">{active ? "Health changes gradually using service/replacement dates and mileage." : "Add a vehicle to see its health breakdown."}</small>
                            </div>
                        </div>
                        <div className="health-breakdown" id="healthBreakdown">
                            {h && [["Engine", h.engine], ["Battery", h.battery], ["Tyres", h.tyre], ["Brakes", h.brake]].map(([label, value]) => (
                                <div className="health-item" key={label}><span>{label}</span><strong>{value}%</strong></div>
                            ))}
                        </div>
                    </div>
                </section>
            </main>

            <Modal open={editing !== null} onClose={() => setEditing(null)} id="vehicleModal">
                <span className="section-label">GARAGE</span>
                <h2>{editing && editing.id ? "Edit Vehicle" : "Add New Vehicle"}</h2>
                <p className="modal-subtitle">Add your vehicle details to your AutoNexus garage.</p>
                <VehicleForm initial={editing && editing.id ? editing : null} onSubmit={save} busy={saving} error={formError} />
            </Modal>

            {viewing && <VehicleDetails vehicle={vehicles.find(v => v.id === viewing.id) || viewing} bookings={bookings} onClose={() => setViewing(null)} />}
        </>
    );
}
