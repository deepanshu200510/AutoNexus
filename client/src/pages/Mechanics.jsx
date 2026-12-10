import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useNavigate } from "react-router-dom";
import usePageStyles from "../hooks/usePageStyles";
import mechanicsCss from "../styles/pages/mechanics.css?inline";
import useApiData from "../hooks/useApiData";
import Modal from "../components/Modal";
import MapPicker from "../components/MapPicker";
import { AuthImage } from "../components/AuthFile";
import { NotificationBell, ProfileShortcut } from "../components/TopbarActions";
import { api, emitDataChanged } from "../api/client";
import { useToast } from "../context/ToastContext";
import { useConfirm } from "../context/ConfirmContext";
import { StatusBadge } from "../components/PortalLayout";
import { formatDate, formatTime, getActiveVehicle, todayISO } from "../lib/format";
import { getUserLocation, INDIA_CENTER } from "../lib/location";
import { createMap, destroyMap, divIcon, escapeHTML, L } from "../lib/map";
import { Countdown, FlexPicker, priceRange } from "./mechanic/shared";

const DAYS = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];

const garageIcon = (favorite, closed) => divIcon(
    `<div class="mechanic-marker${favorite ? " favorite-marker" : ""}${closed ? " closed-marker" : ""}"><i class="fas ${favorite ? "fa-heart" : "fa-screwdriver-wrench"}"></i></div>`,
    [38, 38], [19, 38], [0, -35]
);
const userIcon = () => divIcon('<div class="user-marker"></div>', [22, 22], [11, 11]);

function ratingText(g) {
    return g.rating !== null ? `★ ${g.rating.toFixed(1)} (${g.ratingCount})` : "New";
}

// "Comes to you · ₹149 visit" / "Individual mechanic" etc.
function providerTags(g) {
    const tags = [];
    if (!g.offersWorkshop) tags.push({ key: "solo", icon: "fa-user-gear", text: "Individual mechanic" });
    if (g.comesToYou) tags.push({ key: "door", icon: "fa-motorcycle", text: `Comes to you${g.doorstepFee ? ` · ₹${g.doorstepFee} visit` : " · free visit"}` });
    if (g.offersWorkshop && g.visitable) tags.push({ key: "shop", icon: "fa-store", text: "Workshop" });
    return tags;
}

function popupHtml(g) {
    return `
        <div class="popup-title">${escapeHTML(g.name)}</div>
        <div class="popup-location">${providerTags(g).map(t => escapeHTML(t.text)).join(" · ")}</div>
        <div class="popup-location">${escapeHTML(g.address)}</div>
        <div class="popup-rating">${ratingText(g)} • ${g.distance.toFixed(1)} km • ${escapeHTML(g.live.label)}</div>
        <div class="popup-service">${g.serviceTags.map(escapeHTML).join(" • ")}</div>
        <button class="popup-button" type="button" data-garage="${escapeHTML(g.id)}">View Details</button>`;
}

const plusDays = (iso, n) => new Date(Date.parse(iso) + n * 864e5).toISOString().slice(0, 10);

/**
 * Book a real garage: service → vehicle → date → free slot → exact or flexible time.
 * Exported so other pages (e.g. "Book again" in Profile) can reuse it.
 */
export function BookingModal({ garage, vehicles, onClose, initialServiceId, origin, initialVehicle, initialSpot, initialMode }) {
    const toast = useToast();
    const navigate = useNavigate();
    const active = getActiveVehicle(vehicles);
    const services = garage.services;
    const today = todayISO();
    const [form, setForm] = useState({
        serviceId: initialServiceId || (services[0] && services[0].id) || "",
        vehicle: (initialVehicle && vehicles.some(v => v.id === initialVehicle) && initialVehicle) || (active ? active.id : ""),
        date: today,
        time: "",
        timeMode: "strict",
        flexMinutes: 30,
        notes: "",
        // Garages that only come to you start on doorstep; everyone else on "visit the garage".
        serviceMode: (initialMode === "doorstep" && garage.offersDoorstep) || (initialMode === "workshop" && !garage.offersWorkshop) || (!initialMode && garage.offersDoorstep && (!garage.offersWorkshop || (garage.comesToYou && !garage.visitable))) ? "doorstep" : "workshop"
    });
    const [spot, setSpot] = useState(() => (initialSpot ? { lat: initialSpot.lat, lng: initialSpot.lng, address: initialSpot.address || "" } : origin ? { lat: origin.lat, lng: origin.lng, address: "" } : { lat: undefined, lng: undefined, address: "" }));
    const canChooseMode = garage.offersWorkshop && garage.offersDoorstep;
    const [slots, setSlots] = useState({ loading: true, list: [], open: true });
    const [error, setError] = useState("");
    const [busy, setBusy] = useState(false);
    const set = (key, value) => setForm(prev => ({ ...prev, [key]: value }));
    const service = services.find(s => s.id === form.serviceId);

    useEffect(() => {
        if (!form.vehicle && active) set("vehicle", active.id);
    }, [active, form.vehicle]);

    // Free slots for the chosen date + service (duration matters for capacity).
    useEffect(() => {
        if (!form.date || !form.serviceId) return undefined;
        let cancelled = false;
        setSlots(s => ({ ...s, loading: true }));
        api(`/garages/${garage.id}/availability`, { query: { date: form.date, serviceId: form.serviceId } })
            .then(data => {
                if (cancelled) return;
                // Times that have already passed today aren't worth showing at all.
                const upcoming = data.slots.filter(sl => !/already passed/i.test(sl.reason || ""));
                setSlots({ loading: false, list: upcoming, open: data.open, hours: data.hours, holiday: data.holiday, allPassed: data.slots.length > 0 && !upcoming.length });
                setForm(prev => (data.slots.some(s => s.time === prev.time && s.available) ? prev : { ...prev, time: "" }));
            })
            .catch(err => !cancelled && setSlots({ loading: false, list: [], open: false, error: err.message }));
        return () => { cancelled = true; };
    }, [garage.id, form.date, form.serviceId]);

    const submit = async event => {
        event.preventDefault();
        if (!vehicles.length) return setError("Add a vehicle on the My Vehicles page before booking.");
        if (!form.serviceId) return setError("Choose a service.");
        if (!form.time) return setError("Pick a time slot.");
        if (form.serviceMode === "doorstep" && !Number.isFinite(spot.lat)) return setError("Drop a pin where the mechanic should come.");
        if (form.serviceMode === "doorstep" && !spot.address.trim()) return setError("Add your address or a landmark so the mechanic can find you.");
        setBusy(true);
        setError("");
        try {
            const data = await api("/bookings", {
                method: "POST",
                body: {
                    garage: garage.id,
                    ...form,
                    flexMinutes: form.timeMode === "flexible" ? Number(form.flexMinutes) : 0,
                    serviceLocation: form.serviceMode === "doorstep" ? { lat: spot.lat, lng: spot.lng, address: spot.address.trim() } : undefined,
                    customerLocation: origin ? { lat: origin.lat, lng: origin.lng } : undefined
                }
            });
            toast(data.message);
            emitDataChanged();
            onClose(true);
        } catch (err) {
            setError(err.message);
        } finally {
            setBusy(false);
        }
    };

    const freeSlots = slots.list.filter(s => s.available);

    return (
        <Modal open onClose={() => onClose(false)} id="bookingModal">
            <span className="section-label">BOOK MECHANIC</span>
            <h2 id="bookingTitle">Book {garage.name}</h2>
            <p className="modal-subtitle" id="bookingSubtitle">{garage.address}{garage.distance !== undefined ? ` • ${garage.distance.toFixed(1)} km away` : ""}</p>

            {!vehicles.length ? (
                <div className="an-booking-empty">
                    <p>You need to add a vehicle before you can book.</p>
                    <button className="book-submit" type="button" onClick={() => navigate("/vehicles")}><i className="fas fa-car" /> Add a vehicle</button>
                </div>
            ) : !services.length ? (
                <p className="an-booking-empty">This garage hasn't listed any services yet.</p>
            ) : (
                <form id="bookingForm" onSubmit={submit}>
                    {error && <div className="an-form-message an-error" role="alert">{error}</div>}
                    <label>Service
                        <select id="bookingService" value={form.serviceId} onChange={e => set("serviceId", e.target.value)}>
                            {services.map(s => <option key={s.id} value={s.id}>{s.name} · {priceRange(s.priceMin, s.priceMax)} · ~{s.durationMins} min</option>)}
                        </select>
                    </label>
                    <label>Vehicle
                        <select id="bookingVehicle" value={form.vehicle} onChange={e => set("vehicle", e.target.value)}>
                            {vehicles.map(v => <option key={v.id} value={v.id}>{v.name}{v.number ? ` - ${v.number}` : ""}</option>)}
                        </select>
                    </label>
                    <div className="an-field-block">
                        <span className="an-field-label">Where should the work happen?</span>
                        {canChooseMode ? (
                            <div className="an-seg" role="radiogroup" aria-label="Where">
                                <button type="button" role="radio" aria-checked={form.serviceMode === "workshop"} className={form.serviceMode === "workshop" ? "active" : ""} onClick={() => set("serviceMode", "workshop")}>
                                    <i className="fas fa-store" /> Visit the garage
                                </button>
                                <button type="button" role="radio" aria-checked={form.serviceMode === "doorstep"} className={form.serviceMode === "doorstep" ? "active" : ""} onClick={() => set("serviceMode", "doorstep")}>
                                    <i className="fas fa-motorcycle" /> Come to me
                                </button>
                            </div>
                        ) : (
                            <p className="an-muted"><i className={`fas ${form.serviceMode === "doorstep" ? "fa-motorcycle" : "fa-store"}`} /> {form.serviceMode === "doorstep" ? "This mechanic comes to you." : "You'll take your vehicle to the garage."}</p>
                        )}
                        {form.serviceMode === "doorstep" && (
                            <div className="an-doorstep">
                                <p className="an-muted">Drop the pin where the mechanic should come (they travel up to {garage.serviceRadiusKm} km){garage.doorstepFee ? `. Visit fee: ₹${garage.doorstepFee}` : ". No visit fee"}.</p>
                                <MapPicker lat={spot.lat} lng={spot.lng} height={220} hint="Click the map to drop a pin where you are."
                                    onChange={p => setSpot(prev => ({ lat: p.lat, lng: p.lng, address: p.address && (!prev.address || prev.address === prev._auto) ? p.address : prev.address, _auto: p.address || prev._auto }))} />
                                <label>Address or landmark
                                    <input type="text" maxLength={200} required placeholder="e.g. House 12, near Sector 17 market" value={spot.address} onChange={e => setSpot(prev => ({ ...prev, address: e.target.value }))} />
                                </label>
                            </div>
                        )}
                    </div>
                    <label>Date
                        <input id="bookingDate" type="date" required min={today} max={plusDays(today, 30)} value={form.date} onChange={e => set("date", e.target.value)} />
                    </label>

                    <div className="an-field-block">
                        <span className="an-field-label">Pick a time {service ? <small>(job takes about {service.durationMins} min)</small> : null}</span>
                        {slots.loading ? <p className="an-muted"><i className="fas fa-spinner fa-spin" /> Checking free slots…</p>
                            : slots.error ? <p className="an-muted">{slots.error}</p>
                                : slots.allPassed ? <p className="an-muted"><i className="fas fa-moon" /> No more slots today. Pick tomorrow or another date.</p>
                                : slots.holiday ? <p className="an-muted"><i className="fas fa-umbrella-beach" /> Day off: {slots.holiday}. Try another date.</p>
                                : !slots.open || !slots.list.length ? <p className="an-muted"><i className="fas fa-store-slash" /> Closed on this day. Try another date.</p>
                                    : (
                                        <>
                                            <div className="an-slots" role="radiogroup" aria-label="Available times">
                                                {slots.list.map(s => (
                                                    <button key={s.time} type="button" role="radio" aria-checked={form.time === s.time}
                                                        className={`an-slot${form.time === s.time ? " selected" : ""}`} disabled={!s.available}
                                                        title={s.available ? `${s.free} bay${s.free === 1 ? "" : "s"} free` : s.reason}
                                                        onClick={() => set("time", s.time)}>
                                                        {formatTime(s.time)}
                                                    </button>
                                                ))}
                                            </div>
                                            {!freeSlots.length && <p className="an-muted">Fully booked on this date. Try another day.</p>}
                                        </>
                                    )}
                    </div>

                    <div className="an-field-block">
                        <span className="an-field-label">Timing</span>
                        <div className="an-seg" role="radiogroup" aria-label="Timing preference">
                            <button type="button" role="radio" aria-checked={form.timeMode === "strict"} className={form.timeMode === "strict" ? "active" : ""} onClick={() => set("timeMode", "strict")}>
                                <i className="fas fa-lock" /> Exact time
                            </button>
                            <button type="button" role="radio" aria-checked={form.timeMode === "flexible"} className={form.timeMode === "flexible" ? "active" : ""} onClick={() => set("timeMode", "flexible")}>
                                <i className="fas fa-arrows-left-right" /> Flexible
                            </button>
                        </div>
                        {form.timeMode === "flexible" && (
                            <div className="an-flex-wrap">
                                <span className="an-flex-hint">How flexible are you?</span>
                                <FlexPicker value={form.flexMinutes} onChange={mins => set("flexMinutes", mins)} time={form.time} />
                                <small className="an-muted">The garage confirms an exact time inside this window. A wider window makes it easier to fit you in.</small>
                            </div>
                        )}
                        {form.time && (
                            <p className="an-summary">
                                <i className="fas fa-calendar-check" /> {formatDate(form.date)}, {formatTime(form.time)}
                                {form.timeMode === "flexible" ? ` (±${form.flexMinutes} min)` : " (exact)"}
                            </p>
                        )}
                    </div>

                    <label>Problem / Notes
                        <textarea id="bookingNotes" maxLength={1000} placeholder="Describe the issue or service you need..." value={form.notes} onChange={e => set("notes", e.target.value)} />
                    </label>
                    <p className="an-muted"><i className="fas fa-circle-info" /> The garage has 15 minutes to accept. You'll get a notification either way.</p>
                    <button className="book-submit" type="submit" disabled={busy || !form.time}>
                        <i className="fas fa-paper-plane" /> {busy ? "Sending request..." : "Send booking request"}
                    </button>
                </form>
            )}
        </Modal>
    );
}

function GarageDetails({ garage, onBook, onClose }) {
    const [data, setData] = useState(null);
    useEffect(() => {
        let cancelled = false;
        api(`/garages/${garage.id}`).then(d => !cancelled && setData(d)).catch(() => {});
        return () => { cancelled = true; };
    }, [garage.id]);
    const g = (data && data.garage) || garage;
    const reviews = (data && data.reviews) || [];
    const hours = [...(g.workingHours || [])].sort((a, b) => ((a.day + 6) % 7) - ((b.day + 6) % 7));

    return (
        <Modal open onClose={onClose} id="garageDetailsModal" contentClassName="modal-content an-garage-modal">
            <span className="section-label">GARAGE DETAILS</span>
            <h2>{g.name}</h2>
            <p className="modal-subtitle">{g.address}{g.phone ? ` • ${g.phone}` : ""}</p>
            <div className="an-provider-tags">
                {!g.offersWorkshop && <span className="an-ptag solo"><i className="fas fa-user-gear" /> Individual mechanic</span>}
                {g.offersWorkshop && <span className="an-ptag shop"><i className="fas fa-store" /> Workshop</span>}
                {g.offersDoorstep && <span className="an-ptag door"><i className="fas fa-motorcycle" /> Doorstep within {g.serviceRadiusKm} km{g.doorstepFee ? ` · ₹${g.doorstepFee} visit` : " · free visit"}</span>}
                {g.experienceYears > 0 && <span className="an-ptag"><i className="fas fa-award" /> {g.experienceYears} yrs experience</span>}
                {g.vehicleTypes && <span className="an-ptag"><i className="fas fa-car-side" /> {g.vehicleTypes.map(v => ({ car: "Cars", bike: "Bikes", commercial: "Commercial" }[v])).join(", ")}</span>}
            </div>
            {g.description && <p className="an-muted">{g.description}</p>}
            {g.holidays && g.holidays.length > 0 && <p className="an-muted"><i className="fas fa-umbrella-beach" /> Days off: {g.holidays.map(h => new Date(`${h.date}T00:00:00`).toLocaleDateString("en-IN", { day: "2-digit", month: "short" })).join(", ")}</p>}

            {g.photos && g.photos.length > 0 && (
                <div className="an-photo-strip">
                    {g.photos.map(p => <div className="an-photo" key={p.id}><AuthImage path={p.url.replace(/^\/api/, "")} alt={g.name} /></div>)}
                </div>
            )}

            <h3 className="an-subhead">Services</h3>
            <div className="an-service-list">
                {g.services.map(s => (
                    <div className="an-service-row" key={s.id}>
                        <div><strong>{s.name}</strong><small>{s.categoryLabel} · ~{s.durationMins} min</small></div>
                        <span>{priceRange(s.priceMin, s.priceMax)}</span>
                        <button type="button" className="action-btn primary" onClick={() => onBook(s.id)}>Book</button>
                    </div>
                ))}
                {!g.services.length && <p className="an-muted">No services listed yet.</p>}
            </div>

            <h3 className="an-subhead">Working hours</h3>
            <div className="an-hours-grid">
                {hours.map(h => (
                    <div key={h.day} className={h.open ? "" : "closed"}>
                        <strong>{DAYS[h.day]}</strong>
                        <span>{h.open ? `${formatTime(h.start)} – ${formatTime(h.end)}` : "Closed"}</span>
                        {h.open && h.breakStart && <small>Break {formatTime(h.breakStart)}–{formatTime(h.breakEnd)}</small>}
                    </div>
                ))}
            </div>

            <h3 className="an-subhead">Reviews {g.ratingCount ? `· ★ ${g.rating.toFixed(1)} (${g.ratingCount})` : ""}</h3>
            {reviews.length ? reviews.map(r => (
                <div className="an-review" key={r.id}>
                    <div><strong>{r.name}</strong> <span className="an-stars">{"★".repeat(r.rating)}{"☆".repeat(5 - r.rating)}</span> <small>{r.service} · {formatDate(r.date)}</small></div>
                    {r.comment && <p>{r.comment}</p>}
                    {r.reply && <p className="an-reply"><strong>Garage:</strong> {r.reply}</p>}
                </div>
            )) : <p className="an-muted">No reviews yet. Reviews come only from customers whose job was completed.</p>}
        </Modal>
    );
}

const ACTIVE_BOOKINGS = ["Requested", "TimeProposed", "Accepted", "OnTheWay", "InProgress"];

/** Your bookings, right on the Find Mechanics page: live status + the most common actions. */
function MyBookingsPanel() {
    const navigate = useNavigate();
    const toast = useToast();
    const confirm = useConfirm();
    const { data } = useApiData("/bookings", { initial: { bookings: [] } });
    const [tab, setTab] = useState("active");
    const [busy, setBusy] = useState("");
    const all = (data && data.bookings) || [];
    const active = all.filter(b => ACTIVE_BOOKINGS.includes(b.status));
    const past = all.filter(b => !ACTIVE_BOOKINGS.includes(b.status)).slice(0, 6);
    const list = tab === "active" ? active : past;

    const act = async (key, path, options) => {
        setBusy(key);
        try {
            const res = await api(path, options);
            toast(res.message);
            emitDataChanged();
        } catch (err) {
            toast(err.message, true);
        } finally {
            setBusy("");
        }
    };
    const cancel = async b => {
        const reason = await confirm({ title: `Cancel the booking with ${b.mechanic}?`, message: "The garage is notified straight away.", input: { label: "Reason (optional)", required: false, multiline: false }, confirmText: "Cancel booking", cancelText: "Keep it", danger: true });
        if (reason === null || reason === false) return;
        act(b.id + "c", `/bookings/${b.id}/cancel`, { method: "POST", body: { reason } });
    };
    const when = b => (b.confirmedDate
        ? `${formatDate(b.confirmedDate)}, ${formatTime(b.confirmedTime)}`
        : `${formatDate(b.date)}, ${formatTime(b.time)}${b.timeMode === "flexible" ? ` ±${b.flexMinutes} min` : ""}`);

    return (
        <section className="panel an-my-bookings" id="myBookings">
            <div className="an-my-bookings-head">
                <div>
                    <span className="section-label">YOUR BOOKINGS</span>
                    <h2>My Bookings</h2>
                </div>
                <div className="an-seg" role="tablist">
                    <button type="button" role="tab" aria-selected={tab === "active"} className={tab === "active" ? "active" : ""} onClick={() => setTab("active")}>Active ({active.length})</button>
                    <button type="button" role="tab" aria-selected={tab === "past"} className={tab === "past" ? "active" : ""} onClick={() => setTab("past")}>Past</button>
                </div>
            </div>
            {!list.length ? (
                <p className="an-muted an-my-bookings-empty">
                    <i className="fas fa-calendar" /> {tab === "active" ? "No active bookings. Pick a garage above and tap Book Now." : "No past bookings yet."}
                </p>
            ) : (
                <div className="an-booking-rows">
                    {list.map(b => (
                        <div className={`an-booking-row${b.status === "TimeProposed" ? " attention" : ""}`} key={b.id}>
                            <div className="an-booking-icon"><i className="fas fa-screwdriver-wrench" /></div>
                            <div className="an-booking-main">
                                <strong>{b.mechanic}</strong>
                                <span>{b.service} · {b.vehicleName || "Vehicle"}{b.serviceMode === "doorstep" ? " · Doorstep" : ""}</span>
                                <span>{when(b)}</span>
                                {b.status === "OnTheWay" && <span className="an-booking-note">Your mechanic is on the way</span>}
                                {b.status === "TimeProposed" && <span className="an-booking-note">New time suggested: {formatDate(b.proposedDate)}, {formatTime(b.proposedTime)}</span>}
                            </div>
                            <div className="an-booking-side">
                                <StatusBadge status={b.status} />
                                {b.status === "Requested" && <Countdown expiresAt={b.expiresAt} />}
                            </div>
                            <div className="an-booking-actions">
                                {b.status === "TimeProposed" && (
                                    <>
                                        <button type="button" className="action-btn primary" disabled={!!busy} onClick={() => act(b.id + "a", `/bookings/${b.id}/proposal`, { method: "POST", body: { accept: true } })}>Accept time</button>
                                        <button type="button" className="action-btn secondary" disabled={!!busy} onClick={() => act(b.id + "d", `/bookings/${b.id}/proposal`, { method: "POST", body: { accept: false } })}>Decline</button>
                                    </>
                                )}
                                {["Requested", "Accepted"].includes(b.status) && (
                                    <button type="button" className="action-btn secondary" disabled={!!busy} onClick={() => cancel(b)}>Cancel</button>
                                )}
                                {b.garagePhone && ACTIVE_BOOKINGS.includes(b.status) && (
                                    <a className="action-btn secondary" href={`tel:${b.garagePhone}`} title={`Call ${b.garagePhone}`}><i className="fas fa-phone" /></a>
                                )}
                                <button type="button" className="action-btn secondary" onClick={() => navigate("/bookings", { state: { openBooking: b.id } })}>
                                    {b.status === "Completed" && !b.rating ? "Rate" : "Details"}
                                </button>
                            </div>
                        </div>
                    ))}
                </div>
            )}
        </section>
    );
}

export default function Mechanics() {
    usePageStyles(mechanicsCss);
    const toast = useToast();
    const { data: vehicleData } = useApiData("/vehicles", { initial: { vehicles: [] } });
    const vehicles = (vehicleData && vehicleData.vehicles) || [];

    const mapElement = useRef(null);
    const mapRef = useRef(null);
    const userMarker = useRef(null);
    const markers = useRef(new Map());
    const detailsRef = useRef(null);
    const selectRef = useRef(null);
    const openDetailsRef = useRef(null);

    const [garages, setGarages] = useState([]);
    const [categories, setCategories] = useState({});
    const [nearest, setNearest] = useState(null);
    const [selectedId, setSelectedId] = useState(null);
    const [center, setCenter] = useState(null);
    const [status, setStatus] = useState("Loading garages...");
    const [resultsNote, setResultsNote] = useState("Finding nearby garages...");
    // ?category=battery (e.g. from the AI assistant's "Find battery mechanics" button)
    const [category, setCategory] = useState(() => {
        try { return new URLSearchParams(window.location.search).get("category") || "all"; } catch { return "all"; }
    });
    const [openOnly, setOpenOnly] = useState(false);
    const [mode, setMode] = useState("all"); // all | workshop | doorstep
    const [vehicleType, setVehicleType] = useState("all"); // all | car | bike | commercial
    const [sort, setSort] = useState("distance");
    const [radius, setRadius] = useState(10);
    const [search, setSearch] = useState("");
    const [booking, setBooking] = useState(null); // { garage, serviceId }
    const [details, setDetails] = useState(null);

    const setUserMarker = useCallback((lat, lng, text) => {
        const map = mapRef.current;
        if (!map) return;
        if (userMarker.current) userMarker.current.setLatLng([lat, lng]);
        else userMarker.current = L.marker([lat, lng], { icon: userIcon(), zIndexOffset: 1000 }).addTo(map);
        userMarker.current.bindPopup(`<strong>Search centre</strong><br><span style="color:#777;font-size:11px;">${escapeHTML(text)}</span>`);
    }, []);

    const loadGarages = useCallback(async (lat, lng, radiusKm) => {
        setStatus("Finding nearby garages...");
        setResultsNote("Searching registered garages...");
        setSelectedId(null);
        try {
            const data = await api("/garages/nearby", { query: { lat, lng, radiusKm } });
            setGarages(data.garages);
            setCategories(data.categories || {});
            setNearest(data.nearest || null);
            setStatus(`${data.garages.length} garage${data.garages.length === 1 ? "" : "s"} within ${data.radiusKm} km`);
            setResultsNote("");
        } catch (err) {
            setGarages([]);
            setNearest(null);
            setStatus("Couldn't load garages.");
            setResultsNote(err.message);
        }
    }, []);

    // Map setup + first location
    useEffect(() => {
        let map;
        try {
            map = createMap(mapElement.current);
            mapRef.current = map;
        } catch {
            setStatus("Map unavailable. Search for a city or location above.");
            return undefined;
        }
        map.on("popupopen", event => {
            const button = event.popup.getElement() && event.popup.getElement().querySelector("[data-garage]");
            // "View Details" opens the full details window (services, prices, hours, photos, reviews).
            if (button) button.onclick = () => {
                const id = button.getAttribute("data-garage");
                map.closePopup();
                if (selectRef.current) selectRef.current(id, false);
                if (openDetailsRef.current) openDetailsRef.current(id);
            };
        });

        if (!navigator.geolocation) {
            setStatus("Location is not supported. Search manually.");
            setResultsNote("Search for a city or location to find nearby garages.");
        } else {
            setStatus("Detecting your current location...");
            getUserLocation()
                .then(({ lat, lng }) => {
                    if (!mapRef.current) return;
                    setCenter({ lat, lng, name: "Your current location" });
                    map.setView([lat, lng], 13);
                    setUserMarker(lat, lng, "Your current location");
                })
                .catch(() => {
                    setStatus("Location permission denied. Search manually.");
                    setResultsNote("Allow location access or enter a city/location above.");
                });
        }
        const current = markers.current;
        return () => {
            mapRef.current = null;
            userMarker.current = null;
            current.clear();
            destroyMap(map);
        };
    }, [setUserMarker]);

    // (Re)load whenever the search centre or radius changes
    useEffect(() => {
        if (center) loadGarages(center.lat, center.lng, radius);
    }, [center, radius, loadGarages]);

    // Refresh live status / favourites when something changes elsewhere
    useEffect(() => {
        const onChange = () => center && loadGarages(center.lat, center.lng, radius);
        window.addEventListener("autonexus:data-updated", onChange);
        return () => window.removeEventListener("autonexus:data-updated", onChange);
    }, [center, radius, loadGarages]);

    const visible = useMemo(() => {
        const list = garages.filter(g =>
            (category === "all" || g.services.some(s => s.category === category)) &&
            (!openOnly || g.live.open) &&
            (mode === "all" || (mode === "doorstep" ? g.comesToYou : g.visitable)) &&
            // Profiles without vehicle types (older ones) work on everything.
            (vehicleType === "all" || !g.vehicleTypes || !g.vehicleTypes.length || g.vehicleTypes.includes(vehicleType)));
        return list.slice().sort((a, b) => (sort === "rating" ? (b.rating || 0) - (a.rating || 0) : a.distance - b.distance));
    }, [garages, category, openOnly, mode, vehicleType, sort]);

    // Markers for the filtered list
    useEffect(() => {
        const map = mapRef.current;
        if (!map) return;
        markers.current.forEach(marker => map.removeLayer(marker));
        markers.current.clear();
        visible.forEach(g => {
            const marker = L.marker([g.lat, g.lng], { icon: garageIcon(g.favorite, !g.live.open) }).addTo(map).bindPopup(popupHtml(g));
            marker.on("click", () => selectRef.current && selectRef.current(g.id, false));
            markers.current.set(g.id, marker);
        });
    }, [visible]);

    const selected = garages.find(g => g.id === selectedId) || null;

    const selectGarage = useCallback((id, flyTo) => {
        const g = garages.find(item => item.id === id);
        if (!g) return;
        setSelectedId(id);
        if (mapRef.current && flyTo) mapRef.current.flyTo([g.lat, g.lng], 16, { duration: 0.8 });
        const marker = markers.current.get(id);
        if (marker && !marker.isPopupOpen()) marker.openPopup();
        setTimeout(() => detailsRef.current && detailsRef.current.scrollIntoView({ behavior: "smooth", block: "nearest" }), 50);
    }, [garages]);
    selectRef.current = selectGarage;
    openDetailsRef.current = id => {
        const g = garages.find(item => item.id === id);
        if (g) setDetails(g);
    };

    const searchLocation = async () => {
        const q = search.trim();
        if (!q) {
            setStatus("Enter a city or location to search.");
            setResultsNote("No location was entered.");
            return;
        }
        setStatus("Searching location...");
        try {
            const location = await api("/geocode", { query: { q } });
            if (mapRef.current) mapRef.current.setView([location.lat, location.lng], 13);
            setUserMarker(location.lat, location.lng, location.name);
            setCenter(location);
        } catch (err) {
            setStatus("Location search failed.");
            setResultsNote(err.status === 404 ? "Unable to find that location. Try another city or location." : err.message);
        }
    };

    const useMyLocation = () => {
        if (!navigator.geolocation) {
            setStatus("Geolocation is not supported by this browser.");
            return;
        }
        setStatus("Detecting your location...");
        getUserLocation({ force: true })
            .then(({ lat, lng }) => {
                if (mapRef.current) mapRef.current.setView([lat, lng], 13);
                setUserMarker(lat, lng, "Your current location");
                setCenter({ lat, lng, name: "Your current location" });
            })
            .catch(() => {
                setStatus("Location permission denied.");
                setResultsNote("Allow location access or search for a location manually.");
            });
    };

    const toggleFavorite = async (event, g) => {
        event.stopPropagation();
        const next = !g.favorite;
        setGarages(list => list.map(x => (x.id === g.id ? { ...x, favorite: next } : x)));
        try {
            if (next) await api("/mechanics/favorites", { method: "POST", body: { mechanicId: g.id } });
            else await api(`/mechanics/favorites/${g.id}`, { method: "DELETE" });
        } catch (err) {
            setGarages(list => list.map(x => (x.id === g.id ? { ...x, favorite: !next } : x)));
            toast(err.message, true);
        }
    };

    const recenter = () => {
        const map = mapRef.current;
        if (!map) return;
        if (center) map.flyTo([center.lat, center.lng], 13);
        else map.flyTo(INDIA_CENTER, 5);
    };

    const openBooking = (garage, serviceId) => {
        if (garage.live.state === "permanently_closed") return toast("This garage has closed permanently.", true);
        setDetails(null);
        setBooking({ garage, serviceId });
    };

    const resultsText = resultsNote || `${visible.length} garage${visible.length === 1 ? "" : "s"} found`;

    return (
        <>
            <main className="dashboard">
                <header className="topbar">
                    <div className="welcome">
                        <span className="eyebrow">ROADSIDE NETWORK</span>
                        <h1>Find Mechanics</h1>
                        <p>Find verified garages near you, check their hours and free slots, and book the service you need.</p>
                    </div>
                    <div className="top-right">
                        <NotificationBell />
                        <ProfileShortcut />
                    </div>
                </header>

                <section className="search-panel">
                    <div className="search-box">
                        <i className="fas fa-location-dot" />
                        <input id="locationInput" type="text" placeholder="Enter a city or location, e.g. Chandigarh" value={search}
                            onChange={e => setSearch(e.target.value)} onKeyDown={e => e.key === "Enter" && searchLocation()} />
                        <button id="searchLocationBtn" type="button" onClick={searchLocation}>
                            <i className="fas fa-magnifying-glass" /> Search
                        </button>
                    </div>
                    <button className="locate-btn" id="useLocationBtn" type="button" onClick={useMyLocation}>
                        <i className="fas fa-crosshairs" /> Use My Location
                    </button>
                    <select id="serviceFilter" value={category} onChange={e => setCategory(e.target.value)} aria-label="Filter by service">
                        <option value="all">All Services</option>
                        {Object.entries(categories).map(([value, label]) => <option key={value} value={value}>{label}</option>)}
                    </select>
                </section>

                <section className="map-layout">
                    <div className="map-card">
                        <div id="map" ref={mapElement} />
                        <div className="map-overlay top-left">
                            <div className="map-status">
                                <span className="status-dot" />
                                <span id="mapStatus">{status}</span>
                            </div>
                        </div>
                        <div className="map-overlay top-right-map">
                            <button id="recenterBtn" type="button" title="Recenter map" onClick={recenter}><i className="fas fa-location-crosshairs" /></button>
                            <button id="zoomInBtn" type="button" title="Zoom in" onClick={() => mapRef.current && mapRef.current.zoomIn()}><i className="fas fa-plus" /></button>
                            <button id="zoomOutBtn" type="button" title="Zoom out" onClick={() => mapRef.current && mapRef.current.zoomOut()}><i className="fas fa-minus" /></button>
                        </div>
                        <div className="map-legend">
                            <div><span className="legend-dot you" /> You</div>
                            <div><span className="legend-dot mechanic" /> Garage</div>
                            <div><span className="legend-dot favorite" /> Favourite</div>
                        </div>
                    </div>

                    <aside className="mechanic-list-panel">
                        <div className="list-header">
                            <div>
                                <span className="section-label">NEARBY</span>
                                <h2>Garages</h2>
                                <p id="resultsText">{resultsText}</p>
                            </div>
                            <select id="sortFilter" value={sort} onChange={e => setSort(e.target.value)} aria-label="Sort garages">
                                <option value="distance">Nearest</option>
                                <option value="rating">Top Rated</option>
                            </select>
                        </div>
                        <div className="an-list-filters">
                            <label><input type="checkbox" checked={openOnly} onChange={e => setOpenOnly(e.target.checked)} /> Open now</label>
                            <select value={mode} onChange={e => setMode(e.target.value)} aria-label="Workshop or doorstep">
                                <option value="all">Garages + doorstep</option>
                                <option value="workshop">I'll visit a garage</option>
                                <option value="doorstep">Comes to me</option>
                            </select>
                            <select value={vehicleType} onChange={e => setVehicleType(e.target.value)} aria-label="Vehicle type">
                                <option value="all">Any vehicle</option>
                                <option value="car">Cars</option>
                                <option value="bike">Bikes / scooters</option>
                                <option value="commercial">Commercial</option>
                            </select>
                            <select value={radius} onChange={e => setRadius(Number(e.target.value))} aria-label="Search radius">
                                {[5, 10, 25, 50].map(km => <option key={km} value={km}>Within {km} km</option>)}
                            </select>
                        </div>

                        <div id="mechanicList" className="mechanic-list">
                            {!visible.length ? (
                                <div className="empty-list">
                                    <i className="fas fa-magnifying-glass" />
                                    {!center ? "Search a location or allow location access to see garages."
                                        : garages.length ? (vehicleType !== "all" ? `No garages here work on ${{ car: "cars", bike: "bikes", commercial: "commercial vehicles" }[vehicleType]} with these filters.` : "No garages match these filters.")
                                            : `No registered garages within ${radius} km yet.`}
                                    {center && !garages.length && nearest && (
                                        <div className="an-nearest">
                                            <span>Nearest garage: <strong>{nearest.name}</strong>{nearest.city ? `, ${nearest.city}` : ""} · {nearest.distance.toLocaleString("en-IN")} km away</span>
                                            <button type="button" className="action-btn primary" onClick={() => {
                                                if (mapRef.current) mapRef.current.setView([nearest.lat, nearest.lng], 13);
                                                setUserMarker(nearest.lat, nearest.lng, nearest.city || nearest.name);
                                                setCenter({ lat: nearest.lat, lng: nearest.lng, name: nearest.city || nearest.name });
                                            }}>
                                                <i className="fas fa-location-arrow" /> Show garages there
                                            </button>
                                        </div>
                                    )}
                                </div>
                            ) : visible.map(g => (
                                <div key={g.id} className={`mechanic-card ${selectedId === g.id ? "selected" : ""}`} role="button" tabIndex={0}
                                    onClick={() => selectGarage(g.id, true)} onKeyDown={e => e.key === "Enter" && selectGarage(g.id, true)}>
                                    <div className="mechanic-top">
                                        <div className="mechanic-list-avatar"><i className={`fas ${g.offersWorkshop ? "fa-screwdriver-wrench" : "fa-user-gear"}`} /></div>
                                        <div className="mechanic-main">
                                            <strong>{g.name}</strong>
                                            <span>{g.address}</span>
                                        </div>
                                        <button type="button" className={`favorite-btn ${g.favorite ? "active" : ""}`} title={g.favorite ? "Remove favourite" : "Favourite"}
                                            aria-pressed={g.favorite} onClick={event => toggleFavorite(event, g)}>
                                            <i className="fas fa-heart" />
                                        </button>
                                    </div>
                                    <div className="mechanic-meta">
                                        <span className="rating">{ratingText(g)}</span>
                                        <span className="distance">{g.distance.toFixed(1)} km away</span>
                                        <span className={`open-status ${g.live.open ? "" : "is-closed"}`}>{g.live.label}</span>
                                    </div>
                                    <div className="an-provider-tags">
                                        {providerTags(g).map(t => <span className={`an-ptag ${t.key}`} key={t.key}><i className={`fas ${t.icon}`} /> {t.text}</span>)}
                                        {g.vehicleTypes && g.vehicleTypes.length > 0 && <span className="an-ptag veh"><i className={`fas ${g.vehicleTypes.length === 1 && g.vehicleTypes[0] === "bike" ? "fa-motorcycle" : "fa-car"}`} /> {g.vehicleTypes.map(v => ({ car: "Cars", bike: "Bikes", commercial: "Commercial" }[v])).join(" · ")}</span>}
                                    </div>
                                    <div className="service-tags">
                                        {g.serviceTags.slice(0, 4).map(s => <span className="service-tag" key={s}>{s}</span>)}
                                        {g.live.open && <span className="service-tag an-free-tag">{g.offersWorkshop ? `${g.freeNow} of ${g.capacity} bays free` : g.freeNow ? "Available now" : "Busy right now"}</span>}
                                    </div>
                                </div>
                            ))}
                        </div>
                    </aside>
                </section>

                <section className="selected-mechanic panel" id="selectedMechanic" ref={detailsRef}>
                    {!selected ? (
                        <div className="selected-placeholder">
                            <div className="placeholder-icon"><i className="fas fa-map-location-dot" /></div>
                            <div>
                                <span className="section-label">GARAGE DETAILS</span>
                                <h2>Select a garage</h2>
                                <p>Click a marker or garage card to see services, prices, hours and reviews.</p>
                            </div>
                        </div>
                    ) : (
                        <div className="selected-content">
                            <div>
                                <div className="selected-info">
                                    <div className="selected-avatar"><i className="fas fa-screwdriver-wrench" /></div>
                                    <div>
                                        <span className="section-label">SELECTED GARAGE</span>
                                        <h2>{selected.name}</h2>
                                        <p>{selected.address}</p>
                                    </div>
                                </div>
                                <div className="selected-stats">
                                    <div className="selected-stat"><i className="fas fa-star" /> {ratingText(selected)}</div>
                                    <div className="selected-stat"><i className="fas fa-location-dot" /> {selected.distance.toFixed(1)} km away</div>
                                    <div className="selected-stat"><i className="fas fa-clock" /> {selected.live.label} · {selected.live.todayHours}</div>
                                    <div className="selected-stat"><i className="fas fa-wrench" /> {selected.services.length} services</div>
                                </div>
                                {selected.live.state === "temporarily_closed" && (
                                    <p className="an-muted"><i className="fas fa-store-slash" /> Temporarily closed{selected.live.closedUntil ? ` until ${new Date(selected.live.closedUntil).toLocaleString("en-IN", { day: "2-digit", month: "short", hour: "2-digit", minute: "2-digit" })}` : ""}. You can book a time after it reopens.</p>
                                )}
                            </div>
                            <div className="selected-actions">
                                <button className="action-btn secondary" type="button" onClick={() => setDetails(selected)}>
                                    <i className="fas fa-circle-info" /> Services & reviews
                                </button>
                                <button className="action-btn primary" type="button" onClick={() => openBooking(selected)}>
                                    <i className="fas fa-calendar-check" /> Book Now
                                </button>
                            </div>
                        </div>
                    )}
                </section>

                <MyBookingsPanel />

                <div className="api-note">
                    <i className="fas fa-circle-info" />
                    <span>
                        Only garages approved by the AutoNexus team are listed. The map uses <strong>Leaflet</strong> with
                        OpenStreetMap tiles; city search uses OpenStreetMap's Nominatim. Internet access is required for the map.
                    </span>
                </div>
            </main>

            {details && <GarageDetails garage={details} onClose={() => setDetails(null)} onBook={serviceId => openBooking(details, serviceId)} />}
            {booking && <BookingModal garage={booking.garage} initialServiceId={booking.serviceId} vehicles={vehicles} origin={center} onClose={() => setBooking(null)} />}
        </>
    );
}
