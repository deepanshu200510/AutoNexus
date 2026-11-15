import { useEffect, useRef } from "react";
import { createMap, destroyMap, divIcon, escapeHTML, L } from "../lib/map";

const COLORS = { online: "#0b8064", approved: "#2f6fd6", pending: "#c98a00", rejected: "#8a8f99", suspended: "#d23b3b" };

/** Admin map of every garage / mechanic, coloured by status, with doorstep radius rings. */
export default function ProvidersMap({ points, height = 360, onSelect }) {
    const el = useRef(null);
    const mapRef = useRef(null);
    const layer = useRef(null);
    const selectRef = useRef(onSelect);
    selectRef.current = onSelect;

    useEffect(() => {
        const map = createMap(el.current, { zoomControl: true });
        mapRef.current = map;
        layer.current = L.layerGroup().addTo(map);
        return () => { mapRef.current = null; destroyMap(map); };
    }, []);

    useEffect(() => {
        const map = mapRef.current;
        if (!map || !layer.current) return;
        layer.current.clearLayers();
        const bounds = [];
        points.forEach(p => {
            if (!Number.isFinite(p.lat)) return;
            const key = p.status === "approved" ? (p.online ? "online" : "approved") : p.status;
            const color = COLORS[key] || "#8a8f99";
            const icon = divIcon(`<div class="pt-job-pin" style="background:${color}"><i class="fas ${p.type === "mobile" ? "fa-motorcycle" : "fa-store"}"></i></div>`, [30, 30], [15, 30], [0, -26]);
            const marker = L.marker([p.lat, p.lng], { icon }).bindPopup(`<strong>${escapeHTML(p.name)}</strong><br>${escapeHTML(p.city || "")} · ${escapeHTML(key === "online" ? "online now" : p.status)}${p.type !== "garage" ? ` · doorstep ${p.radius} km` : ""}<br><button type="button" class="popup-button" data-garage="${escapeHTML(p.id)}">Open</button>`);
            marker.on("popupopen", e => {
                const btn = e.popup.getElement() && e.popup.getElement().querySelector("[data-garage]");
                if (btn) btn.onclick = () => selectRef.current && selectRef.current(p.id);
            });
            layer.current.addLayer(marker);
            if (p.radius && p.status === "approved") layer.current.addLayer(L.circle([p.lat, p.lng], { radius: p.radius * 1000, color, weight: 1, fillOpacity: 0.04, dashArray: "4 6" }));
            bounds.push([p.lat, p.lng]);
        });
        if (bounds.length) {
            const fit = () => { if (!mapRef.current || map._anRemoved) return; map.invalidateSize({ animate: false, pan: false }); map.fitBounds(L.latLngBounds(bounds), { padding: [30, 30], maxZoom: 13, animate: false }); };
            fit();
            setTimeout(fit, 350); // again once the card has its final size
        }
    }, [points]);

    return (
        <div>
            <div ref={el} className="pt-map" style={{ height }} />
            <div className="pt-map-legend">
                <span><i className="dot" style={{ background: COLORS.online }} /> Online now</span>
                <span><i className="dot" style={{ background: COLORS.approved }} /> Approved, offline</span>
                <span><i className="dot" style={{ background: COLORS.pending }} /> Pending</span>
                <span><i className="dot" style={{ background: COLORS.suspended }} /> Suspended</span>
                <span><i className="fas fa-motorcycle" /> Doorstep mechanic (ring = travel area)</span>
            </div>
        </div>
    );
}
