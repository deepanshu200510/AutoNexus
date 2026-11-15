import { useCallback, useEffect, useRef, useState } from "react";
import usePageStyles from "../hooks/usePageStyles";
import sosCss from "../styles/pages/sos.css?inline";
import useApiData from "../hooks/useApiData";
import Modal from "../components/Modal";
import { NotificationBell, ProfileShortcut } from "../components/TopbarActions";
import { api, emitDataChanged } from "../api/client";
import { useToast } from "../context/ToastContext";
import { useConfirm } from "../context/ConfirmContext";
import { StatusBadge } from "../components/PortalLayout";
import { getActiveVehicle } from "../lib/format";
import { getUserLocation } from "../lib/location";
import { createMap, destroyMap, divIcon, L } from "../lib/map";

const SERVICE_CARDS = [
    ["Flat Tyre", "fa-circle-dot", "Flat Tyre", "Tyre change or repair"],
    ["Dead Battery", "fa-car-battery", "Dead Battery", "Jump start assistance"],
    ["Engine Problem", "fa-gears", "Engine Problem", "Mechanical assistance"],
    ["Fuel Assistance", "fa-gas-pump", "Fuel Assistance", "Ran out of fuel"],
    ["Vehicle Towing", "fa-truck-pickup", "Vehicle Towing", "Need a tow truck"],
    ["Other Emergency", "fa-ellipsis", "Other", "Something else"]
];
const SOS_TYPES = ["General Roadside Assistance", "Flat Tyre", "Dead Battery", "Engine Problem", "Fuel Assistance", "Vehicle Towing", "Other Emergency"];

function locationText(loc) {
    return `${loc.latitude.toFixed(5)}, ${loc.longitude.toFixed(5)}`;
}

function mapsLink(loc) {
    return `https://www.google.com/maps?q=${loc.latitude},${loc.longitude}`;
}

export default function Sos() {
    usePageStyles(sosCss);
    const toast = useToast();
    const confirm = useConfirm();
    const { data: sosData } = useApiData("/sos", { initial: { events: [], active: null } });
    const { data: contactData } = useApiData("/contacts", { initial: { contacts: [] } });
    const { data: vehicleData } = useApiData("/vehicles", { initial: { vehicles: [] } });
    const history = (sosData && sosData.events) || [];
    const activeRequest = (sosData && sosData.active) || null;
    const contacts = (contactData && contactData.contacts) || [];
    const vehicles = (vehicleData && vehicleData.vehicles) || [];
    const selectedVehicle = getActiveVehicle(vehicles);

    const [currentLocation, setCurrentLocation] = useState(null);
    const [locationState, setLocationState] = useState({ status: "Not shared", text: "Tap the button below to detect location." });
    const [shareStatus, setShareStatus] = useState("Not shared");
    const [selectedService, setSelectedService] = useState("General Roadside Assistance");
    const [sosModal, setSosModal] = useState(false);
    const [sosForm, setSosForm] = useState({ type: "General Roadside Assistance", details: "" });
    const [sending, setSending] = useState(false);
    const [contactModal, setContactModal] = useState(false);
    const [contactForm, setContactForm] = useState({ name: "", phone: "", relation: "" });
    const [contactError, setContactError] = useState("");
    const [vehicleModal, setVehicleModal] = useState(false);
    const [vehicleChoice, setVehicleChoice] = useState("");

    const mapElement = useRef(null);
    const mapRef = useRef(null);
    const marker = useRef(null);
    const circle = useRef(null);

    useEffect(() => {
        let map;
        try {
            map = createMap(mapElement.current, { zoomControl: true });
            mapRef.current = map;
        } catch {
            return undefined;
        }
        return () => {
            mapRef.current = null;
            marker.current = null;
            circle.current = null;
            destroyMap(map);
        };
    }, []);

    // Show the location on the map whenever it changes.
    const shownLocation = currentLocation || (activeRequest && activeRequest.location) || null;
    useEffect(() => {
        const map = mapRef.current;
        if (!map || !shownLocation) return;
        const { latitude: lat, longitude: lng } = shownLocation;
        const accuracy = shownLocation.accuracy || 30;
        if (!marker.current) {
            marker.current = L.marker([lat, lng], { icon: divIcon('<div class="user-map-marker"></div>', [18, 18], [9, 9]) })
                .addTo(map).bindPopup("<strong>Your current location</strong>");
        } else {
            marker.current.setLatLng([lat, lng]);
        }
        if (circle.current) {
            circle.current.setLatLng([lat, lng]);
            circle.current.setRadius(accuracy);
        } else {
            circle.current = L.circle([lat, lng], { radius: accuracy, color: "#ff5c67", fillColor: "#ff5c67", fillOpacity: 0.08, weight: 1 }).addTo(map);
        }
        map.flyTo([lat, lng], 16, { duration: 0.8 });
    }, [shownLocation && shownLocation.latitude, shownLocation && shownLocation.longitude]); // eslint-disable-line react-hooks/exhaustive-deps

    const detectLocation = useCallback(async () => {
        setLocationState({ status: "Detecting...", text: "Requesting browser location permission..." });
        if (!navigator.geolocation) {
            setLocationState({ status: "Unavailable", text: "Geolocation is not supported by this browser." });
            return null;
        }
        try {
            const { lat, lng, accuracy } = await getUserLocation({ force: true });
            const loc = { latitude: lat, longitude: lng, accuracy };
            setCurrentLocation(loc);
            setLocationState({ status: "Location available", text: `${locationText(loc)} • ±${Math.round(accuracy)}m` });
            setShareStatus("Ready to share");
            return loc;
        } catch {
            setCurrentLocation(null);
            setLocationState({ status: "Permission denied", text: "Allow location access to share your position." });
            return null;
        }
    }, []);

    const shareLocation = async () => {
        // The old version re-called itself after a fixed 1.5 s wait, which
        // silently did nothing if GPS took longer. Now it waits for the fix.
        const loc = currentLocation || (await detectLocation());
        if (!loc) return;
        const text = `My AutoNexus location: ${locationText(loc)} ${mapsLink(loc)}`;
        if (navigator.share) {
            try {
                await navigator.share({ title: "AutoNexus Emergency Location", text });
                setShareStatus("Location shared");
            } catch {
                /* user closed the share sheet */
            }
        } else if (navigator.clipboard) {
            try {
                await navigator.clipboard.writeText(text);
                setShareStatus("Location copied");
                toast("Location details copied to your clipboard.");
            } catch {
                toast(text, false, 8000);
            }
        } else {
            toast(text, false, 8000);
        }
    };

    const openSos = type => {
        setSosForm({ type: type || selectedService, details: "" });
        setSosModal(true);
    };

    const confirmSos = async () => {
        setSending(true);
        try {
            // Try to attach a location if we don't have one yet (cached is fine here).
            let loc = currentLocation;
            if (!loc && navigator.geolocation) {
                try {
                    const fix = await getUserLocation({ geoOptions: { enableHighAccuracy: true, timeout: 8000, maximumAge: 60000 } });
                    loc = { latitude: fix.lat, longitude: fix.lng, accuracy: fix.accuracy };
                    setCurrentLocation(loc);
                    setLocationState({ status: "Location available", text: `${locationText(loc)} • ±${Math.round(fix.accuracy || 0)}m` });
                } catch {
                    loc = null;
                }
            }
            const result = await api("/sos", {
                method: "POST",
                body: {
                    type: sosForm.type,
                    details: sosForm.details.trim(),
                    source: "sos-page",
                    vehicle: selectedVehicle ? selectedVehicle.id : undefined,
                    location: loc
                }
            });
            setSosModal(false);
            emitDataChanged();
            toast(loc ? result.message : "SOS created without your location, so nearby garages couldn't be alerted. Allow location access and try again.", !loc || !result.alerted, 6000);
        } catch (err) {
            toast(err.message, true);
        } finally {
            setSending(false);
        }
    };

    const cancelRequest = async () => {
        if (!activeRequest) return;
        if (!(await confirm({ title: "Cancel your SOS request?", message: activeRequest.status === "Assigned" ? `${activeRequest.garageName} is on the way. They'll be told you no longer need help.` : "Nearby garages will stop seeing your request.", confirmText: "Cancel SOS", cancelText: "Keep it", danger: true }))) return;
        try {
            const data = await api(`/sos/${activeRequest.id}/cancel`, { method: "PATCH" });
            emitDataChanged();
            toast(data.message);
        } catch (err) {
            toast(err.message, true);
        }
    };

    const resolveRequest = async () => {
        if (!activeRequest) return;
        try {
            const data = await api(`/sos/${activeRequest.id}/resolve`, { method: "PATCH" });
            emitDataChanged();
            toast(data.message);
        } catch (err) {
            toast(err.message, true);
        }
    };

    const deleteRequest = async item => {
        if (!(await confirm({ title: "Delete this SOS request?", message: "It will be removed from your history.", confirmText: "Delete", danger: true }))) return;
        try {
            await api(`/sos/${item.id}`, { method: "DELETE" });
            emitDataChanged();
        } catch (err) {
            toast(err.message, true);
        }
    };

    const saveContact = async event => {
        event.preventDefault();
        setContactError("");
        try {
            await api("/contacts", { method: "POST", body: contactForm });
            setContactModal(false);
            setContactForm({ name: "", phone: "", relation: "" });
            emitDataChanged();
        } catch (err) {
            setContactError(err.message);
        }
    };

    const removeContact = async contact => {
        if (!(await confirm({ title: `Remove ${contact.name}?`, message: "They'll be removed from your emergency contacts.", confirmText: "Remove", danger: true }))) return;
        try {
            await api(`/contacts/${contact.id}`, { method: "DELETE" });
            emitDataChanged();
        } catch (err) {
            toast(err.message, true);
        }
    };

    // Opens the phone's SMS app with the location pre-filled (the panel
    // promised contacts "can be quickly notified", but nothing did that).
    const smsHref = contact => {
        const loc = currentLocation || (activeRequest && activeRequest.location);
        const body = loc
            ? `I need roadside help. My location: ${mapsLink(loc)}`
            : "I need roadside help. I'll share my location shortly.";
        return `sms:${contact.phone.replace(/\s+/g, "")}?body=${encodeURIComponent(body)}`;
    };

    const applyVehicle = async () => {
        if (!vehicleChoice) return;
        try {
            await api(`/vehicles/${vehicleChoice}/activate`, { method: "PATCH" });
            setVehicleModal(false);
            emitDataChanged();
        } catch (err) {
            toast(err.message, true);
        }
    };

    return (
        <>
            <main className="dashboard">
                <header className="topbar">
                    <div className="welcome">
                        <span className="eyebrow">EMERGENCY ASSISTANCE</span>
                        <h1>Emergency SOS</h1>
                        <p>Get roadside assistance quickly and share your location with people you trust.</p>
                    </div>
                    <div className="top-right">
                        <NotificationBell />
                        <ProfileShortcut />
                    </div>
                </header>

                <section className="emergency-hero">
                    <div className="hero-content">
                        <div className="warning-icon"><i className="fas fa-triangle-exclamation" /></div>
                        <div>
                            <span className="section-label">QUICK RESPONSE</span>
                            <h2>Need help on the road?</h2>
                            <p>Request roadside assistance, share your current location, or contact one of your emergency contacts.</p>
                        </div>
                    </div>
                    <button className="main-sos" id="mainSosBtn" type="button" onClick={() => openSos()}>
                        <span className="sos-ring"><i className="fas fa-location-crosshairs" /></span>
                        <span><strong>REQUEST SOS</strong><small>Start roadside assistance</small></span>
                    </button>
                </section>

                {activeRequest && (
                    <section className={`an-sos-live ${activeRequest.status.toLowerCase()}`} aria-live="polite">
                        <div className="an-sos-live-icon">
                            <i className={`fas ${activeRequest.status === "Assigned" ? "fa-truck-fast" : "fa-satellite-dish"}`} />
                        </div>
                        <div className="an-sos-live-body">
                            <StatusBadge status={activeRequest.status} />
                            {activeRequest.status === "Assigned" ? (
                                <>
                                    <h2>{activeRequest.garageName} is coming to help</h2>
                                    <p>{activeRequest.type}{activeRequest.vehicleName ? ` • ${activeRequest.vehicleName}` : ""}. Keep your phone nearby — they may call you.</p>
                                </>
                            ) : (
                                <>
                                    <h2>Looking for a garage near you…</h2>
                                    <p>
                                        {activeRequest.location
                                            ? (activeRequest.notifiedGarages && activeRequest.notifiedGarages.length
                                                ? `${activeRequest.notifiedGarages.length} nearby garage${activeRequest.notifiedGarages.length === 1 ? " has" : "s have"} been alerted. The first to accept will be shown here.`
                                                : "No nearby garages are taking SOS calls right now. Call an emergency contact or 112 if you're in danger.")
                                            : "Your location wasn't shared, so garages couldn't be alerted. Allow location and send a new SOS."}
                                    </p>
                                </>
                            )}
                        </div>
                        <div className="an-sos-live-actions">
                            {activeRequest.status === "Assigned" && activeRequest.garagePhone && (
                                <a className="share-btn" href={`tel:${activeRequest.garagePhone.replace(/\s+/g, "")}`}><i className="fas fa-phone" /> Call {activeRequest.garagePhone}</a>
                            )}
                            <button className="an-sos-btn ok" type="button" onClick={resolveRequest}><i className="fas fa-circle-check" /> I'm OK now</button>
                            <button className="an-sos-btn" type="button" onClick={cancelRequest}><i className="fas fa-xmark" /> Cancel</button>
                        </div>
                    </section>
                )}

                <section className="status-grid">
                    <div className="status-card">
                        <div className="status-icon location"><i className="fas fa-location-dot" /></div>
                        <div>
                            <span>YOUR LOCATION</span>
                            <strong id="locationStatus">{locationState.status}</strong>
                            <p id="coordinates">{locationState.text}</p>
                        </div>
                        <button className="small-action" id="locationBtn" type="button" title="Detect my location" onClick={detectLocation}>
                            <i className="fas fa-crosshairs" />
                        </button>
                    </div>

                    <div className="status-card">
                        <div className="status-icon vehicle"><i className="fas fa-car" /></div>
                        <div>
                            <span>SELECTED VEHICLE</span>
                            <strong id="vehicleName">{selectedVehicle ? selectedVehicle.name : "No vehicle selected"}</strong>
                            {/* This line used to stay "Vehicle information" forever. */}
                            <p id="vehicleNumber">{selectedVehicle ? selectedVehicle.number || "No registration" : "Add a vehicle on My Vehicles"}</p>
                        </div>
                        <button className="small-action" id="vehicleBtn" type="button" title="Change vehicle" onClick={() => {
                            if (!vehicles.length) { toast("Add a vehicle on My Vehicles first.", true); return; }
                            setVehicleChoice(selectedVehicle ? selectedVehicle.id : vehicles[0].id);
                            setVehicleModal(true);
                        }}>
                            <i className="fas fa-pen" />
                        </button>
                    </div>

                    <div className="status-card">
                        <div className="status-icon response"><i className="fas fa-headset" /></div>
                        <div>
                            <span>ASSISTANCE STATUS</span>
                            <strong id="assistanceStatus" className={`assist-${activeRequest ? activeRequest.status.toLowerCase() : "ready"}`}>
                                {!activeRequest ? "Ready" : activeRequest.status === "Assigned" ? "Help is coming" : "Searching for help"}
                            </strong>
                            <p id="assistanceSubtext">{!activeRequest ? "No active request" : activeRequest.status === "Assigned" ? `${activeRequest.garageName} accepted` : `${activeRequest.type} • waiting for a garage`}</p>
                        </div>
                        <button className="small-action" id="cancelBtn" type="button" title="Cancel request" disabled={!activeRequest} onClick={cancelRequest}>
                            <i className="fas fa-xmark" />
                        </button>
                    </div>
                </section>

                <section className="content-grid">
                    <div className="panel">
                        <div className="panel-header">
                            <div>
                                <span className="section-label">ROADSIDE SERVICES</span>
                                <h2>What do you need?</h2>
                            </div>
                            <i className="fas fa-toolbox" />
                        </div>
                        <div className="service-grid">
                            {SERVICE_CARDS.map(([service, icon, title, text]) => (
                                <button key={service} type="button" className={`service-card${selectedService === service ? " selected" : ""}`}
                                    onClick={() => { setSelectedService(service); openSos(service); }}>
                                    <div className="service-icon"><i className={`fas ${icon}`} /></div>
                                    <strong>{title}</strong>
                                    <span>{text}</span>
                                </button>
                            ))}
                        </div>
                    </div>

                    <div className="panel contacts-panel">
                        <div className="panel-header">
                            <div>
                                <span className="section-label">SAFETY</span>
                                <h2>Emergency Contacts</h2>
                            </div>
                            <button className="add-contact" id="addContactBtn" type="button" aria-label="Add emergency contact"
                                onClick={() => { setContactError(""); setContactModal(true); }}>
                                <i className="fas fa-plus" />
                            </button>
                        </div>
                        <p className="panel-description">Your selected contacts can be quickly notified when you request assistance.</p>
                        <div id="contactsList">
                            {!contacts.length ? (
                                <div className="empty-contact">No emergency contacts added yet.</div>
                            ) : contacts.map(contact => (
                                <div className="contact-row" key={contact.id}>
                                    <div className="contact-avatar"><i className="fas fa-user" /></div>
                                    <div className="contact-info">
                                        <strong>{contact.name}</strong>
                                        <span>{contact.relation}{contact.phone ? ` • ${contact.phone}` : ""}</span>
                                    </div>
                                    <div className="contact-actions">
                                        <button type="button" title="Call" aria-label={`Call ${contact.name}`}
                                            onClick={() => { window.location.href = `tel:${contact.phone.replace(/\s+/g, "")}`; }}>
                                            <i className="fas fa-phone" />
                                        </button>
                                        <button type="button" title="Text my location" aria-label={`Text ${contact.name} my location`}
                                            onClick={() => { window.location.href = smsHref(contact); }}>
                                            <i className="fas fa-comment-sms" />
                                        </button>
                                        <button className="remove" type="button" title="Remove" aria-label={`Remove ${contact.name}`} onClick={() => removeContact(contact)}>
                                            <i className="fas fa-trash" />
                                        </button>
                                    </div>
                                </div>
                            ))}
                        </div>
                    </div>
                </section>

                <section className="bottom-grid">
                    <div className="panel location-panel">
                        <div className="panel-header">
                            <div>
                                <span className="section-label">LOCATION SHARING</span>
                                <h2>Share My Location</h2>
                            </div>
                            <i className="fas fa-location-crosshairs" />
                        </div>
                        <div className="location-preview">
                            <div id="map" ref={mapElement} />
                            <div className="location-details">
                                <div>
                                    <span>LOCATION STATUS</span>
                                    <strong id="shareStatus">{shareStatus}</strong>
                                </div>
                                <button className="share-btn" id="shareLocationBtn" type="button" onClick={shareLocation}>
                                    <i className="fas fa-share-nodes" /> Share Location
                                </button>
                            </div>
                        </div>
                    </div>

                    <div className="panel history-panel">
                        <div className="panel-header">
                            <div>
                                <span className="section-label">ACTIVITY</span>
                                <h2>Recent SOS Requests</h2>
                            </div>
                            <i className="fas fa-clock-rotate-left" />
                        </div>
                        <div id="historyList">
                            {!history.length ? (
                                <div className="empty-contact">No SOS requests yet.</div>
                            ) : history.slice(0, 5).map(item => {
                                const date = new Date(item.time || item.createdAt);
                                return (
                                    <div className="history-row" key={item.id}>
                                        <div className="history-icon"><i className="fas fa-location-crosshairs" /></div>
                                        <div className="history-info">
                                            <strong>{item.type}</strong>
                                            <span>
                                                {date.toLocaleDateString("en-IN")} • {date.toLocaleTimeString("en-IN", { hour: "2-digit", minute: "2-digit" })}
                                                {item.vehicleName ? ` • ${item.vehicleName}` : ""}
                                                {item.garageName ? ` • ${item.garageName}` : ""}
                                            </span>
                                        </div>
                                        <StatusBadge status={item.status} />
                                        {!["Searching", "Assigned"].includes(item.status) && (
                                            <button className="remove-history" type="button" title="Delete request" aria-label="Delete request" onClick={() => deleteRequest(item)}>
                                                <i className="fas fa-trash" />
                                            </button>
                                        )}
                                    </div>
                                );
                            })}
                        </div>
                    </div>
                </section>

                <div className="safety-note">
                    <i className="fas fa-circle-info" />
                    <div>
                        <strong>Important</strong>
                        <p>
                            AutoNexus roadside assistance is a vehicle-support feature. For immediate danger, injury, fire,
                            or other life-threatening situations, call <a href="tel:112" style={{ color: "inherit", fontWeight: 700 }}>112</a> or
                            your local emergency services directly.
                        </p>
                    </div>
                </div>
            </main>

            <Modal open={sosModal} onClose={() => setSosModal(false)} id="sosModal" contentClassName="modal-content sos-modal">
                <div className="modal-warning"><i className="fas fa-triangle-exclamation" /></div>
                <span className="section-label">EMERGENCY REQUEST</span>
                <h2>Request roadside assistance?</h2>
                <p>Your selected vehicle, current location (if available), and chosen assistance type will be used to create this request.</p>
                <label>Assistance Type
                    <select id="sosType" value={sosForm.type} onChange={e => setSosForm({ ...sosForm, type: e.target.value })}>
                        {SOS_TYPES.map(t => <option key={t}>{t}</option>)}
                    </select>
                </label>
                <label>Additional Details
                    <textarea id="sosDetails" placeholder="Tell the mechanic what happened..." maxLength={1000}
                        value={sosForm.details} onChange={e => setSosForm({ ...sosForm, details: e.target.value })} />
                </label>
                <div className="confirm-actions">
                    <button className="secondary-btn" id="cancelSos" type="button" onClick={() => setSosModal(false)}>Cancel</button>
                    <button className="confirm-sos" id="confirmSos" type="button" onClick={confirmSos} disabled={sending}>
                        <i className="fas fa-location-crosshairs" /> {sending ? "Sending..." : "Confirm SOS"}
                    </button>
                </div>
            </Modal>

            <Modal open={contactModal} onClose={() => setContactModal(false)} id="contactModal">
                <span className="section-label">SAFETY CONTACT</span>
                <h2>Add Emergency Contact</h2>
                <p className="modal-subtitle">Add someone you trust for quick access during a roadside emergency.</p>
                <form id="contactForm" onSubmit={saveContact}>
                    {contactError && <div className="an-form-message an-error" role="alert">{contactError}</div>}
                    <label>Name<input id="contactName" type="text" placeholder="Contact name" required maxLength={80}
                        value={contactForm.name} onChange={e => setContactForm({ ...contactForm, name: e.target.value })} /></label>
                    <label>Phone Number<input id="contactPhone" type="tel" placeholder="Phone number" required pattern="\+?[0-9\s\-]{7,20}"
                        title="7-20 digits, may start with +" value={contactForm.phone} onChange={e => setContactForm({ ...contactForm, phone: e.target.value })} /></label>
                    <label>Relationship<input id="contactRelation" type="text" placeholder="e.g. Parent, Friend" required maxLength={40}
                        value={contactForm.relation} onChange={e => setContactForm({ ...contactForm, relation: e.target.value })} /></label>
                    <button className="save-btn" type="submit"><i className="fas fa-user-plus" /> Save Contact</button>
                </form>
            </Modal>

            <Modal open={vehicleModal} onClose={() => setVehicleModal(false)} id="sosVehicleModal" contentClassName="modal-content small">
                <span className="section-label">SOS VEHICLE</span>
                <h2>Select Vehicle</h2>
                <p className="modal-subtitle">Choose the vehicle for this emergency request.</p>
                <select id="sosVehicleSelect" value={vehicleChoice} onChange={e => setVehicleChoice(e.target.value)}>
                    {vehicles.map(v => <option key={v.id} value={v.id}>{v.name || "Vehicle"} — {v.number || "No registration"}</option>)}
                </select>
                <button className="primary-btn" type="button" onClick={applyVehicle}>Use This Vehicle</button>
            </Modal>
        </>
    );
}
