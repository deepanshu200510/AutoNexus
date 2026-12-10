import { useCallback, useEffect, useRef, useState } from "react";
import { useNavigate } from "react-router-dom";
import usePageStyles from "../hooks/usePageStyles";
import dashboardCss from "../styles/pages/dashboard.css?inline";
import useApiData from "../hooks/useApiData";
import Modal from "../components/Modal";
import VehicleForm, { formToPayload, validateVehicle } from "../components/VehicleForm";
import { NotificationIconButton, ProfileShortcut, ThemeButton } from "../components/TopbarActions";
import { api, emitDataChanged } from "../api/client";
import { useAuth } from "../context/AuthContext";
import { useToast } from "../context/ToastContext";
import { useConfirm } from "../context/ConfirmContext";
import { StatusBadge } from "../components/PortalLayout";
import { daysRemaining, EMPTY_HEALTH, formatDate, formatTime, getActiveVehicle } from "../lib/format";
import { getUserLocation } from "../lib/location";
import { createMap, destroyMap, divIcon, escapeHTML, L } from "../lib/map";

const ACTIVE_BOOKINGS = ["Requested", "TimeProposed", "Accepted", "OnTheWay", "InProgress"];
const FINISHED_BOOKINGS = ["Completed", "Rejected", "Expired", "Cancelled"];
const EMPTY = { vehicles: [], documents: [], bookings: [], reminders: [], sosCount: 0 };

function HealthItem({ id, label, value }) {
    return (
        <div className="health-item">
            <span>{label}</span><strong id={`${id}HealthText`}>{value}%</strong>
            <div><span id={`${id}HealthBar`} style={{ width: `${value}%` }} /></div>
        </div>
    );
}

function useClock() {
    const [now, setNow] = useState(() => new Date());
    useEffect(() => {
        const timer = setInterval(() => setNow(new Date()), 1000);
        return () => clearInterval(timer);
    }, []);
    return now.toLocaleTimeString("en-IN", { hour: "2-digit", minute: "2-digit", second: "2-digit" });
}

function DashboardMap({ onMechanicsCount }) {
    const navigate = useNavigate();
    const toast = useToast();
    const element = useRef(null);
    const mapRef = useRef(null);
    const layers = useRef({ user: null, mechanics: [] });
    const [status, setStatus] = useState("LIVE MAP");
    const [subtitle, setSubtitle] = useState("Loading nearby service locations...");
    const [count, setCount] = useState(0);

    const loadMechanics = useCallback(async (lat, lng) => {
        const map = mapRef.current;
        if (!map) return;
        setStatus("Finding garages...");
        try {
            const { garages: mechanics, nearest } = await api("/garages/nearby", { query: { lat, lng, radiusKm: 15 } });
            if (!mapRef.current) return;
            layers.current.mechanics.forEach(marker => map.removeLayer(marker));
            layers.current.mechanics = mechanics.map(place => {
                const marker = L.marker([place.lat, place.lng], {
                    icon: divIcon('<div class="map-mechanic-marker"><i class="fas fa-wrench"></i></div>', [29, 29], [14, 29], [0, -26])
                }).addTo(map).bindPopup(
                    `<strong>${escapeHTML(place.name)}</strong><br><span style="font-size:11px;color:#777;">${escapeHTML(place.live.label)} • ${place.distance.toFixed(1)} km${place.rating !== null ? ` • ★ ${place.rating.toFixed(1)}` : ""}</span><br><br>` +
                    '<button type="button" data-action="full-map" style="padding:6px 9px;border:0;border-radius:6px;background:#C8A96A;color:#111;cursor:pointer;">Book on full map</button>'
                );
                marker.on("popupopen", event => {
                    const button = event.popup.getElement() && event.popup.getElement().querySelector('[data-action="full-map"]');
                    if (button) button.onclick = () => navigate("/mechanics");
                });
                return marker;
            });

            if (layers.current.user) layers.current.user.setLatLng([lat, lng]);
            else {
                layers.current.user = L.marker([lat, lng], {
                    icon: divIcon('<div class="map-user-marker"></div>', [17, 17], [8.5, 8.5]),
                    zIndexOffset: 1000
                }).addTo(map).bindPopup("Your Location");
            }

            setStatus(`${mechanics.length} garage${mechanics.length === 1 ? "" : "s"}`);
            setCount(mechanics.length);
            setSubtitle(mechanics.length ? "Verified garages within 15 km." : nearest ? `None within 15 km. Nearest: ${nearest.name}${nearest.city ? `, ${nearest.city}` : ""} (${Math.round(nearest.distance)} km).` : "No registered garages yet.");
            if (onMechanicsCount) onMechanicsCount(mechanics.length);
        } catch (err) {
            setStatus("Couldn't load garages");
            setSubtitle(err.message);
        }
    }, [navigate, onMechanicsCount]);

    useEffect(() => {
        let map;
        try {
            map = createMap(element.current, { zoomControl: "custom" });
            mapRef.current = map;
        } catch (err) {
            setStatus("Map unavailable — open Mechanics to search manually.");
            return undefined;
        }

        if (!navigator.geolocation) {
            setStatus("Location unavailable — open Mechanics to search manually.");
        } else {
            setStatus("Detecting your location...");
            // Reuses a recently granted location instead of prompting again.
            getUserLocation()
                .then(({ lat, lng }) => {
                    if (!mapRef.current) return;
                    map.setView([lat, lng], 13);
                    loadMechanics(lat, lng);
                })
                .catch(() => {
                    setStatus("Location permission denied — no fake location is shown.");
                    setSubtitle("Allow location access or open Mechanics to search a city.");
                });
        }

        return () => {
            mapRef.current = null;
            layers.current = { user: null, mechanics: [] };
            destroyMap(map);
        };
    }, [loadMechanics]);

    const locate = () => {
        if (!navigator.geolocation) {
            toast("Geolocation is not supported.", true);
            return;
        }
        setStatus("Locating you...");
        getUserLocation({ force: true })
            .then(({ lat, lng }) => {
                if (!mapRef.current) return;
                mapRef.current.flyTo([lat, lng], 14, { duration: 0.7 });
                loadMechanics(lat, lng);
            })
            .catch(() => setStatus("Location permission denied"));
    };

    return (
        <div className="panel map-panel">
            <div className="panel-title">
                <div>
                    <span className="section-label">LIVE LOCATION</span>
                    <h2>Nearby Mechanics</h2>
                    <p id="mapSubtitle">{subtitle}</p>
                </div>
                <button className="secondary-btn small" type="button" onClick={() => navigate("/mechanics")}>
                    Full Map <i className="fas fa-arrow-up-right-from-square" />
                </button>
            </div>
            <div className="map-wrap">
                <div id="dashboardMap" ref={element} />
                <div className="map-live"><span /><strong id="mapStatus">{status}</strong></div>
                <button className="map-locate" id="locateBtn" type="button" title="Locate me" onClick={locate}><i className="fas fa-crosshairs" /></button>
            </div>
            <div className="map-footer">
                <span><i className="fas fa-circle user-dot" /> You</span>
                <span><i className="fas fa-location-dot mechanic-dot" /> Garage</span>
                <strong id="nearbyCount">{count} nearby</strong>
            </div>
        </div>
    );
}

export default function Dashboard() {
    usePageStyles(dashboardCss);
    const navigate = useNavigate();
    const { user } = useAuth();
    const toast = useToast();
    const confirm = useConfirm();
    const { data } = useApiData("/dashboard", { initial: EMPTY });
    const db = data || EMPTY;
    const [vehicleModal, setVehicleModal] = useState(false);
    const [vehicleError, setVehicleError] = useState("");
    const [saving, setSaving] = useState(false);
    const [sosBusy, setSosBusy] = useState(false);
    const clock = useClock();

    const active = getActiveVehicle(db.vehicles);
    const health = active ? active.health : EMPTY_HEALTH;
    const activeList = db.bookings.filter(b => ACTIVE_BOOKINGS.includes(b.status));
    const activeBookings = activeList.length;
    const nextAppointment = activeList
        .filter(b => b.confirmedDate && !["InProgress", "OnTheWay"].includes(b.status))
        .sort((a, b) => `${a.confirmedDate} ${a.confirmedTime}`.localeCompare(`${b.confirmedDate} ${b.confirmedTime}`))[0];
    const inProgress = activeList.find(b => b.status === "InProgress" || b.status === "OnTheWay");
    const needsAnswer = activeList.find(b => b.status === "TimeProposed");
    const pendingReminders = db.reminders.filter(r => !r.completed);
    const upcoming = pendingReminders
        .slice()
        .sort((a, b) => String(a.date || "9999-12-31").localeCompare(String(b.date || "9999-12-31")))
        .slice(0, 5);
    // Upcoming / active bookings first (soonest first), then the latest finished ones.
    const whenKey = b => `${b.confirmedDate || b.date} ${b.confirmedTime || b.time}`;
    const upcomingList = db.bookings.filter(b => !FINISHED_BOOKINGS.includes(b.status)).sort((a, b) => whenKey(a).localeCompare(whenKey(b)));
    const pastList = db.bookings.filter(b => FINISHED_BOOKINGS.includes(b.status));
    const recentBookings = [...upcomingList, ...pastList].slice(0, 6);
    const docs = db.documents.slice(0, 5);
    const insuranceDays = active ? daysRemaining(active.insurance) : Infinity;

    const switchVehicle = async id => {
        try {
            await api(`/vehicles/${id}/activate`, { method: "PATCH" });
            emitDataChanged();
        } catch (err) {
            toast(err.message, true);
        }
    };

    const saveVehicle = async form => {
        const problem = validateVehicle(form);
        if (problem) return setVehicleError(problem);
        setSaving(true);
        setVehicleError("");
        try {
            await api("/vehicles", { method: "POST", body: formToPayload(form) });
            setVehicleModal(false);
            toast("Vehicle added successfully.");
            emitDataChanged();
        } catch (err) {
            setVehicleError(err.message);
        } finally {
            setSaving(false);
        }
    };

    const deleteBooking = async booking => {
        if (!(await confirm({ title: "Remove this booking?", message: `The ${booking.service || ""} booking with ${booking.mechanic || "this garage"} will be removed from your history.`, confirmText: "Remove", danger: true }))) return;
        try {
            await api(`/bookings/${booking.id}`, { method: "DELETE" });
            toast("Booking removed.");
            emitDataChanged();
        } catch (err) {
            toast(err.message, true);
        }
    };

    const triggerSOS = async () => {
        if (!navigator.geolocation) {
            toast("Geolocation is not supported by this browser.", true);
            return;
        }
        setSosBusy(true);
        try {
            // Emergency SOS always takes a fresh, precise GPS fix.
            const { lat, lng, accuracy } = await getUserLocation({
                force: true,
                geoOptions: { enableHighAccuracy: true, timeout: 10000, maximumAge: 0 }
            });
            const result = await api("/sos", {
                method: "POST",
                body: {
                    type: "Quick SOS",
                    source: "dashboard",
                    details: "Triggered from the Dashboard quick action.",
                    vehicle: active ? active.id : undefined,
                    location: { latitude: lat, longitude: lng, accuracy }
                }
            });
            emitDataChanged();
            toast(result.message || "Emergency SOS sent.");
            navigate("/sos");
        } catch (err) {
            toast(err && err.code ? "Please allow location access to use Emergency SOS." : err.message, true);
        } finally {
            setSosBusy(false);
        }
    };

    return (
        <>
            <main className="dashboard">
                <header className="topbar">
                    <div>
                        <span className="eyebrow">AUTONEXUS CONTROL CENTER</span>
                        <h1>Welcome, <span id="userName">{(user && user.name) || "Driver"}</span> 👋</h1>
                        <p>Your complete vehicle, maintenance and roadside command center.</p>
                    </div>
                    <div className="top-actions">
                        <div className="live-pill"><span /> LIVE SYNC</div>
                        <NotificationIconButton />
                        <ThemeButton />
                        <ProfileShortcut className="profile-btn" button />
                    </div>
                </header>

                <section className="stats-grid">
                    <div className="stat">
                        <div className="stat-icon gold"><i className="fas fa-car" /></div>
                        <div><small>VEHICLES</small><strong id="vehicleCount">{db.vehicles.length}</strong><span>Registered</span></div>
                    </div>
                    <div className="stat">
                        <div className="stat-icon blue"><i className="fas fa-folder" /></div>
                        <div><small>DOCUMENTS</small><strong id="documentCount">{db.documents.length}</strong><span>Tracked</span></div>
                    </div>
                    <div className="stat">
                        <div className="stat-icon purple"><i className="fas fa-calendar-check" /></div>
                        <div><small>BOOKINGS</small><strong id="bookingCount">{db.bookings.length}</strong><span id="bookingSub">{activeBookings} active</span></div>
                    </div>
                    <div className="stat">
                        <div className="stat-icon green"><i className="fas fa-bell" /></div>
                        {/* Counts pending reminders, matching the "Need attention" label (it used to count completed ones too). */}
                        <div><small>REMINDERS</small><strong id="reminderCount">{pendingReminders.length}</strong><span>Need attention</span></div>
                    </div>
                    <div className="stat">
                        <div className="stat-icon red"><i className="fas fa-triangle-exclamation" /></div>
                        <div><small>SOS</small><strong id="sosCount">{db.sosCount}</strong><span>Emergency events</span></div>
                    </div>
                </section>

                <section className="hero-grid">
                    <div className="hero-vehicle panel">
                        <div className="hero-copy">
                            <span className="section-label">ACTIVE VEHICLE</span>
                            <div className="hero-title-row">
                                <h2 id="heroName">{active ? active.name || "Vehicle" : "No Vehicle Added"}</h2>
                                {db.vehicles.length > 1 && (
                                    <select id="activeVehicleSelect" className="vehicle-switcher" value={active.id} onChange={e => switchVehicle(e.target.value)} aria-label="Active vehicle">
                                        {db.vehicles.map(v => (
                                            <option key={v.id} value={v.id}>{v.name || "Vehicle"}{v.number ? ` • ${v.number}` : ""}</option>
                                        ))}
                                    </select>
                                )}
                            </div>
                            <p>Registration Number</p>
                            <h3 id="heroNumber">{active ? active.number || "------" : "------"}</h3>
                            <div className="hero-tags">
                                <span id="heroFuel">Fuel: {active ? active.fuel || "--" : "--"}</span>
                                <span id="heroInsurance">
                                    Insurance: {insuranceDays === Infinity ? "--" : insuranceDays < 0 ? "Expired" : `${insuranceDays}d`}
                                </span>
                                <span id="heroHealth">Health: {active ? `${health.overall}%` : "--"}</span>
                            </div>
                            <div className="hero-actions">
                                <button className="primary-btn" type="button" onClick={() => navigate("/vehicles")}>
                                    Manage Vehicle <i className="fas fa-arrow-right" />
                                </button>
                                <button className="secondary-btn" type="button" onClick={() => { setVehicleError(""); setVehicleModal(true); }}>
                                    <i className="fas fa-plus" /> Add Vehicle
                                </button>
                            </div>
                        </div>
                        <div className="hero-car">
                            <i className="fas fa-car-side" />
                            <span>{active ? "ACTIVE" : "EMPTY"}</span>
                        </div>
                    </div>

                    <div className="health-card panel">
                        <div className="panel-title">
                            <div>
                                <span className="section-label">VEHICLE HEALTH</span>
                                <h2 id="healthScore">{active ? `${health.overall}%` : "--%"}</h2>
                            </div>
                            <i className="fas fa-heart-pulse" />
                        </div>
                        <HealthItem id="engine" label="Engine" value={health.engine} />
                        <HealthItem id="battery" label="Battery" value={health.battery} />
                        <HealthItem id="tyre" label="Tyres" value={health.tyre} />
                        <HealthItem id="brake" label="Brakes" value={health.brake} />
                        <button className="text-link" type="button" onClick={() => navigate("/vehicles")}>
                            View vehicle details <i className="fas fa-arrow-right" />
                        </button>
                    </div>
                </section>

                <section className="main-grid">
                    <DashboardMap />

                    <div className="panel reminders-panel">
                        <div className="panel-title">
                            <div>
                                <span className="section-label">ATTENTION</span>
                                <h2>Upcoming Reminders</h2>
                            </div>
                            <button className="text-link" type="button" onClick={() => navigate("/reminders")}>View all</button>
                        </div>
                        <div id="remindersList">
                            {upcoming.length ? upcoming.map(item => {
                                const days = daysRemaining(item.date);
                                const status = days < 0 ? "danger" : days <= 7 ? "warning" : "good";
                                const label = days < 0 ? "Overdue" : days === 0 ? "Today" : `${days}d left`;
                                return (
                                    <div className="list-item" key={item.id}>
                                        <div className="list-icon"><i className="fas fa-calendar-check" /></div>
                                        <div className="list-copy">
                                            <strong>{item.title || "Reminder"}</strong>
                                            <span>{item.category || "Vehicle"} • {item.vehicleName || "—"} • {formatDate(item.date)}</span>
                                        </div>
                                        <span className={`badge-status ${status}`}>{label}</span>
                                    </div>
                                );
                            }) : (
                                <div className="empty"><i className="fas fa-circle-check" /><br />No upcoming reminders.</div>
                            )}
                        </div>
                    </div>
                </section>

                <section className="content-grid">
                    <div className="panel">
                        <div className="panel-title">
                            <div>
                                <span className="section-label">SERVICE</span>
                                <h2>My Bookings</h2>
                            </div>
                            <button className="text-link" type="button" onClick={() => navigate("/bookings")}>All bookings</button>
                        </div>
                        {(inProgress || needsAnswer || nextAppointment) && (
                            <button type="button" className={`an-next-appt${needsAnswer && !inProgress ? " attention" : ""}`} onClick={() => navigate("/bookings", { state: { openBooking: (inProgress || needsAnswer || nextAppointment).id } })}>
                                <i className={`fas ${inProgress ? "fa-screwdriver-wrench" : needsAnswer ? "fa-clock-rotate-left" : "fa-calendar-check"}`} />
                                <span>
                                    {inProgress ? <><strong>{inProgress.status === "OnTheWay" ? "Your mechanic is on the way" : "Work in progress"}</strong> {inProgress.service} · {inProgress.mechanic}</>
                                        : needsAnswer ? <><strong>New time suggested</strong> {needsAnswer.mechanic} proposed {formatDate(needsAnswer.proposedDate)}, {formatTime(needsAnswer.proposedTime)}. Tap to respond.</>
                                            : <><strong>Next appointment</strong> {nextAppointment.service} at {nextAppointment.mechanic} · {formatDate(nextAppointment.confirmedDate)}, {formatTime(nextAppointment.confirmedTime)}</>}
                                </span>
                                <i className="fas fa-chevron-right" />
                            </button>
                        )}
                        <div className="table-scroll">
                            <table>
                                <thead>
                                    <tr><th>Garage</th><th>Vehicle</th><th>Date</th><th>Status</th><th /></tr>
                                </thead>
                                <tbody id="bookingTable">
                                    {recentBookings.length ? recentBookings.map(booking => (
                                        <tr key={booking.id}>
                                            <td><strong>{booking.mechanic || "Mechanic"}</strong>{!FINISHED_BOOKINGS.includes(booking.status) && <small className="an-upcoming-tag">Upcoming</small>}</td>
                                            <td>{booking.vehicleName || "--"}</td>
                                            <td>{formatDate(booking.confirmedDate || booking.date)}</td>
                                            <td><StatusBadge status={booking.status} /></td>
                                            <td>
                                                {FINISHED_BOOKINGS.includes(booking.status) && !booking.rating ? (
                                                    <button className="row-delete-btn" type="button" title="Remove booking" aria-label="Remove booking" onClick={() => deleteBooking(booking)}>
                                                        <i className="fas fa-trash" />
                                                    </button>
                                                ) : (
                                                    <button className="row-delete-btn neutral" type="button" title="View booking" aria-label="View booking" onClick={() => navigate("/bookings", { state: { openBooking: booking.id } })}>
                                                        <i className="fas fa-chevron-right" />
                                                    </button>
                                                )}
                                            </td>
                                        </tr>
                                    )) : (
                                        <tr><td colSpan={5} className="empty">No mechanic bookings yet. <button className="text-link" type="button" onClick={() => navigate("/mechanics")}>Find a garage</button></td></tr>
                                    )}
                                </tbody>
                            </table>
                        </div>
                    </div>

                    <div className="panel">
                        <div className="panel-title">
                            <div>
                                <span className="section-label">DOCUMENTS</span>
                                <h2>Document Status</h2>
                            </div>
                            <button className="text-link" type="button" onClick={() => navigate("/documents")}>Manage</button>
                        </div>
                        <div id="documentsList">
                            {docs.length ? docs.map(doc => {
                                const days = daysRemaining(doc.expiry);
                                let status = "good";
                                let label = "Valid";
                                if (days <= 30) {
                                    status = days < 0 ? "danger" : "warning";
                                    label = days < 0 ? "Expired" : days === 0 ? "Today" : `${days}d left`;
                                }
                                return (
                                    <div className="list-item" key={doc.id}>
                                        <div className="list-icon"><i className="fas fa-file-lines" /></div>
                                        <div className="list-copy">
                                            <strong>{doc.name || "Document"}</strong>
                                            <span>{doc.expiry ? formatDate(doc.expiry) : "No expiry date"}</span>
                                        </div>
                                        <span className={`badge-status ${status}`}>{label}</span>
                                    </div>
                                );
                            }) : (
                                <div className="list-item">
                                    <div className="list-icon"><i className="fas fa-folder-open" /></div>
                                    <div className="list-copy">
                                        <strong>No tracked documents</strong>
                                        <span>Open Documents to add or manage papers.</span>
                                    </div>
                                    <button className="text-link" type="button" onClick={() => navigate("/documents")}>Open</button>
                                </div>
                            )}
                        </div>
                    </div>
                </section>

                <section className="quick-grid">
                    <button className="quick-card" type="button" onClick={() => navigate("/mechanics")}>
                        <i className="fas fa-location-dot" /><strong>Find Mechanic</strong><span>Locate nearby help</span>
                    </button>
                    <button className="quick-card" type="button" onClick={() => navigate("/documents")}>
                        <i className="fas fa-cloud-arrow-up" /><strong>Documents</strong><span>Manage vehicle papers</span>
                    </button>
                    <button className="quick-card" type="button" onClick={() => navigate("/assistant")}>
                        <i className="fas fa-robot" /><strong>Ask AI</strong><span>Diagnose a problem</span>
                    </button>
                    <button className="quick-card" type="button" onClick={() => navigate("/reminders", { state: { openAdd: true } })}>
                        <i className="fas fa-calendar-plus" /><strong>Add Reminder</strong><span>Stay ahead of service</span>
                    </button>
                    <button className="quick-card sos" type="button" onClick={triggerSOS} disabled={sosBusy}>
                        <i className="fas fa-triangle-exclamation" /><strong>{sosBusy ? "Locating..." : "Emergency SOS"}</strong><span>Get roadside assistance</span>
                    </button>
                </section>

                <section className="ai-sos-grid">
                    <div className="ai-banner">
                        <div className="ai-icon"><i className="fas fa-robot" /></div>
                        <div>
                            <span className="section-label">AUTONEXUS AI</span>
                            <h2>Vehicle problem?</h2>
                            <p>Get troubleshooting guidance, maintenance suggestions and repair-cost advice.</p>
                        </div>
                        <button type="button" onClick={() => navigate("/assistant")}>Open AI <i className="fas fa-arrow-right" /></button>
                    </div>
                    <div className="sos-banner">
                        <div className="sos-icon"><i className="fas fa-triangle-exclamation" /></div>
                        <div>
                            <span className="section-label">24/7 EMERGENCY</span>
                            <h2>Need roadside assistance?</h2>
                            <p>Share your location and request help from the Emergency SOS page.</p>
                        </div>
                        <button type="button" onClick={() => navigate("/sos")}>Open SOS <i className="fas fa-arrow-right" /></button>
                    </div>
                </section>

                <footer>
                    <span>© {new Date().getFullYear()} AutoNexus • Smart Vehicle Assistance Platform</span>
                    <span>Live sync <strong id="footerTime">{clock}</strong></span>
                </footer>
            </main>

            <Modal open={vehicleModal} onClose={() => setVehicleModal(false)} id="vehicleModal" closeClassName="modal-close">
                <span className="section-label">GARAGE</span>
                <h2>Add New Vehicle</h2>
                <p>Add your vehicle details to your AutoNexus garage.</p>
                <VehicleForm variant="dashboard" onSubmit={saveVehicle} busy={saving} error={vehicleError} />
            </Modal>
        </>
    );
}
