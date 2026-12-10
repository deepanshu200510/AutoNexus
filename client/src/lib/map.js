import L from "leaflet";
import { INDIA_CENTER } from "./location";

export { L };

export const TILE_URL = "https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png";
export const TILE_ATTRIBUTION = '&copy; <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noreferrer">OpenStreetMap</a> contributors';

/**
 * Creates a Leaflet map inside `element` with OpenStreetMap tiles.
 * Returns the map; call map.remove() on unmount.
 */
export function createMap(element, { zoomControl = false, zoomPosition = "bottomright", center = INDIA_CENTER, zoom = 5 } = {}) {
    const map = L.map(element, { zoomControl: zoomControl === true }).setView(center, zoom);
    L.tileLayer(TILE_URL, { maxZoom: 19, attribution: TILE_ATTRIBUTION }).addTo(map);
    if (zoomControl === "custom") L.control.zoom({ position: zoomPosition }).addTo(map);
    // Fix tile sizing when the map sits inside a grid/card that sizes after mount.
    setTimeout(() => map.invalidateSize(), 250);
    return map;
}

export function divIcon(html, size, anchor, popupAnchor) {
    return L.divIcon({ className: "", html, iconSize: size, iconAnchor: anchor, popupAnchor });
}

export function escapeHTML(value) {
    return String(value ?? "").replace(/[&<>"']/g, char => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#039;" }[char]));
}
