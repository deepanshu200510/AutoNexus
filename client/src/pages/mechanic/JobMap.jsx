import { useEffect, useRef, useState } from "react";
import Modal from "../../components/Modal";
import { createMap, destroyMap, divIcon, escapeHTML, L } from "../../lib/map";
import { formatTime } from "../../lib/format";
import { useGarage } from "./MechanicArea";

/* Where the customer is, for a booking: the doorstep address, or where they booked from. */
export function customerPoint(b) {
    return b.serviceLocation || b.customerLocation || null;
}

export function directionsUrl(point, from) {
    const dest = `${point.lat},${point.lng}`;
    return from
        ? `https://www.google.com/maps/dir/?api=1&origin=${from.lat},${from.lng}&destination=${dest}`
        : `https://www.google.com/maps/search/?api=1&query=${dest}`;
}

const pin = (cls, icon) => divIcon(`<div class="pt-job-pin ${cls}"><i class="fas ${icon}"></i></div>`, [32, 32], [16, 32], [0, -28]);

/** Map with your base, the customer, and a line between them. */
export function MiniJobMap({ booking, height = 260 }) {
    const { garage } = useGarage();
    const el = useRef(null);
    const point = customerPoint(booking);
    useEffect(() => {
        if (!point || !el.current) return undefined;
        const map = createMap(el.current, { zoomControl: true, center: [point.lat, point.lng], zoom: 14 });
        const you = [garage.lat, garage.lng];
        const them = [point.lat, point.lng];
        L.marker(you, { icon: pin("base", garage.offersWorkshop ? "fa-store" : "fa-house") }).addTo(map).bindPopup(garage.offersWorkshop ? "Your garage" : "Your base");
        L.marker(them, { icon: pin("customer", "fa-user") }).addTo(map)
            .bindPopup(`<strong>${escapeHTML(booking.customerName || "Customer")}</strong><br>${escapeHTML(point.address || (booking.serviceMode === "doorstep" ? "Service location" : "Where they booked from"))}`);
        L.polyline([you, them], { color: "#c8a96a", weight: 3, dashArray: "6 8" }).addTo(map);
        map.fitBounds(L.latLngBounds([you, them]), { padding: [40, 40], maxZoom: 15, animate: false });
        return () => destroyMap(map);
    }, [booking.id]); // eslint-disable-line react-hooks/exhaustive-deps
    if (!point) return null;
    return <div ref={el} className="pt-map" style={{ height }} />;
}

/** Address + distance + "Map" and "Directions" buttons, for request and job cards. */
export function JobLocation({ booking }) {
    const { garage } = useGarage();
    const [open, setOpen] = useState(false);
    const point = customerPoint(booking);
    const doorstep = booking.serviceMode === "doorstep";
    if (!point) {
        return <p className="pt-job-loc muted"><i className="fas fa-store" /> Customer comes to your garage{doorstep ? "" : " (location not shared)"}.</p>;
    }
    return (
        <>
            <div className={`pt-job-loc${doorstep ? " doorstep" : ""}`}>
                <i className={`fas ${doorstep ? "fa-location-dot" : "fa-street-view"}`} />
                <div>
                    <strong>{doorstep ? "Go to customer" : "Customer comes to you"}{booking.distanceKm !== null && booking.distanceKm !== undefined ? ` · ${booking.distanceKm} km away` : ""}</strong>
                    <span>{doorstep ? point.address || "Pinned on the map" : "Booked from about here"}</span>
                </div>
                <div className="pt-row">
                    <button type="button" className="pt-btn sm" onClick={() => setOpen(true)}><i className="fas fa-map" /> Map</button>
                    <a className="pt-btn sm" href={directionsUrl(point, { lat: garage.lat, lng: garage.lng })} target="_blank" rel="noreferrer"><i className="fas fa-diamond-turn-right" /> Directions</a>
                </div>
            </div>
            {open && (
                <Modal open onClose={() => setOpen(false)} contentClassName="pt-modal wide" closeClassName="close">
                    <h2>{booking.customerName} · {booking.service}</h2>
                    <p className="pt-subtitle">
                        {doorstep ? `Doorstep: ${point.address || "pinned location"}` : "The customer will come to your garage. This is where they booked from."}
                        {booking.distanceKm !== null && booking.distanceKm !== undefined ? ` · ${booking.distanceKm} km from you` : ""}
                        {booking.confirmedTime ? ` · ${formatTime(booking.confirmedTime)}` : ""}
                    </p>
                    <MiniJobMap booking={booking} height={360} />
                    <div className="pt-modal-actions">
                        {booking.customerPhone && <a className="pt-btn" href={`tel:${booking.customerPhone}`}><i className="fas fa-phone" /> Call {booking.customerPhone}</a>}
                        <a className="pt-btn primary" href={directionsUrl(point, { lat: garage.lat, lng: garage.lng })} target="_blank" rel="noreferrer"><i className="fas fa-diamond-turn-right" /> Open directions</a>
                    </div>
                </Modal>
            )}
        </>
    );
}
