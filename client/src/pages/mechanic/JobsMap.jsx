import { useEffect, useMemo, useRef, useState } from "react";
import { PortalHeader, StatusBadge } from "../../components/PortalLayout";
import useApiData from "../../hooks/useApiData";
import { createMap, destroyMap, divIcon, escapeHTML, L } from "../../lib/map";
import { formatDate, formatTime } from "../../lib/format";
import { useGarage } from "./MechanicArea";
import { customerPoint, directionsUrl } from "./JobMap";
import { Empty } from "./shared";

const STATUS_CLASS = { Requested: "req", TimeProposed: "req", Accepted: "acc", OnTheWay: "way", InProgress: "work" };
const jobPin = (cls, icon) => divIcon(`<div class="pt-job-pin ${cls}"><i class="fas ${icon}"></i></div>`, [32, 32], [16, 32], [0, -28]);

/** Every active request and job on one map, plus nearby SOS calls and your travel radius. */
export default function JobsMap() {
    const { garage } = useGarage();
    const { data } = useApiData("/mechanic/bookings", { query: { scope: "active" } });
    const { data: sosData } = useApiData("/mechanic/sos");
    const el = useRef(null);
    const mapRef = useRef(null);
    const layer = useRef(null);
    const markers = useRef(new Map());
    const [filter, setFilter] = useState("all");

    const jobs = useMemo(() => ((data && data.bookings) || [])
        .filter(b => customerPoint(b))
        .filter(b => filter === "all" || (filter === "doorstep" ? b.serviceMode === "doorstep" : filter === "requests" ? ["Requested", "TimeProposed"].includes(b.status) : ["Accepted", "OnTheWay", "InProgress"].includes(b.status)))
        .sort((a, b) => `${a.confirmedDate || a.date} ${a.confirmedTime || a.time}`.localeCompare(`${b.confirmedDate || b.date} ${b.confirmedTime || b.time}`)), [data, filter]);
    const sos = ((sosData && sosData.nearby) || []).filter(e => e.location);

    useEffect(() => {
        const map = createMap(el.current, { zoomControl: true, center: [garage.lat, garage.lng], zoom: 12 });
        mapRef.current = map;
        L.marker([garage.lat, garage.lng], { icon: jobPin("base", garage.offersWorkshop ? "fa-store" : "fa-house"), zIndexOffset: 1000 }).addTo(map).bindPopup(garage.offersWorkshop ? "Your garage" : "Your base");
        if (garage.offersDoorstep) {
            L.circle([garage.lat, garage.lng], { radius: garage.serviceRadiusKm * 1000, color: "#c8a96a", weight: 1.5, fillColor: "#c8a96a", fillOpacity: 0.06, dashArray: "6 6" }).addTo(map);
        }
        layer.current = L.layerGroup().addTo(map);
        return () => { mapRef.current = null; destroyMap(map); };
    }, [garage.lat, garage.lng, garage.offersDoorstep, garage.serviceRadiusKm, garage.offersWorkshop]);

    useEffect(() => {
        const map = mapRef.current;
        if (!map || !layer.current) return;
        layer.current.clearLayers();
        markers.current.clear();
        const points = [[garage.lat, garage.lng]];
        // With nothing to show yet, frame the whole travel area instead.
        if (garage.offersDoorstep && !jobs.length && !sos.length) {
            const r = garage.serviceRadiusKm / 111;
            points.push([garage.lat + r, garage.lng + r], [garage.lat - r, garage.lng - r]);
        }
        jobs.forEach(b => {
            const p = customerPoint(b);
            const m = L.marker([p.lat, p.lng], { icon: jobPin(STATUS_CLASS[b.status] || "acc", b.serviceMode === "doorstep" ? "fa-location-dot" : "fa-user") })
                .bindPopup(`<strong>${escapeHTML(b.customerName)}</strong><br>${escapeHTML(b.service)} · ${escapeHTML(formatTime(b.confirmedTime || b.time))}<br><small>${escapeHTML(p.address || (b.serviceMode === "doorstep" ? "Doorstep" : "Booked from here"))}</small>`);
            layer.current.addLayer(m);
            markers.current.set(b.id, m);
            points.push([p.lat, p.lng]);
        });
        sos.forEach(e => {
            const m = L.marker([e.location.latitude, e.location.longitude], { icon: jobPin("sos", "fa-triangle-exclamation") }).bindPopup(`<strong>SOS: ${escapeHTML(e.type)}</strong><br>${e.distance} km away`);
            layer.current.addLayer(m);
            points.push([e.location.latitude, e.location.longitude]);
        });
        if (points.length > 1) {
            const fit = () => { if (!mapRef.current || map._anRemoved) return; map.invalidateSize({ animate: false, pan: false }); map.fitBounds(L.latLngBounds(points), { padding: [40, 40], maxZoom: 15, animate: false }); };
            fit();
            setTimeout(fit, 350);
        }
    }, [jobs, sos.length]); // eslint-disable-line react-hooks/exhaustive-deps

    const focus = b => {
        const m = markers.current.get(b.id);
        if (m && mapRef.current) { mapRef.current.setView(m.getLatLng(), 15); m.openPopup(); }
    };

    return (
        <>
            <PortalHeader eyebrow="Bookings" title="Jobs map" subtitle={garage.offersDoorstep ? `Your requests and jobs on the map. The dashed circle is how far you travel (${garage.serviceRadiusKm} km).` : "Where your customers are booking from."} />
            <div className="pt-tabs" role="tablist">
                {[["all", "All active"], ["requests", "Requests"], ["jobs", "Accepted jobs"], ...(garage.offersDoorstep ? [["doorstep", "Doorstep only"]] : [])].map(([key, label]) => (
                    <button key={key} type="button" role="tab" aria-selected={filter === key} className={filter === key ? "active" : ""} onClick={() => setFilter(key)}>{label}</button>
                ))}
            </div>
            <section className="pt-grid main-side pt-jobs-map">
                <div className="pt-card" style={{ padding: 0, overflow: "hidden" }}>
                    <div ref={el} className="pt-map" style={{ height: 520, borderRadius: 0, border: 0 }} />
                    <div className="pt-map-legend">
                        <span><i className="dot base" /> You</span><span><i className="dot req" /> Request</span><span><i className="dot acc" /> Accepted</span>
                        <span><i className="dot way" /> On the way</span><span><i className="dot work" /> In progress</span><span><i className="dot sos" /> SOS</span>
                    </div>
                </div>
                <div className="pt-card">
                    <span className="pt-label">{jobs.length} on the map</span>
                    <h2>Stops</h2>
                    {jobs.length ? (
                        <div className="pt-list">
                            {jobs.map(b => {
                                const p = customerPoint(b);
                                return (
                                    <div className="pt-list-item" key={b.id}>
                                        <button type="button" className="pt-list-body pt-link-body" onClick={() => focus(b)}>
                                            <strong>{formatTime(b.confirmedTime || b.time)} · {b.customerName}</strong>
                                            <span>{formatDate(b.confirmedDate || b.date)} · {b.service}{b.distanceKm !== null && b.distanceKm !== undefined ? ` · ${b.distanceKm} km` : ""}</span>
                                            <StatusBadge status={b.status} />
                                        </button>
                                        <a className="pt-btn sm" href={directionsUrl(p, { lat: garage.lat, lng: garage.lng })} target="_blank" rel="noreferrer" aria-label="Directions"><i className="fas fa-diamond-turn-right" /></a>
                                    </div>
                                );
                            })}
                        </div>
                    ) : <Empty icon="fa-map-location-dot" title="Nothing to show">Requests and jobs with a customer location appear here.</Empty>}
                </div>
            </section>
        </>
    );
}
