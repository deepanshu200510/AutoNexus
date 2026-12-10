import L from "leaflet";
import { INDIA_CENTER } from "./location";

export { L };

export const TILE_URL = "https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png";
export const TILE_ATTRIBUTION = '&copy; <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noreferrer">OpenStreetMap</a> contributors';

/**
 * Creates a Leaflet map inside `element` with OpenStreetMap tiles.
 * Returns the map; call destroyMap(map) on unmount (not map.remove()).
 */
export function createMap(element, { zoomControl = false, zoomPosition = "bottomright", center = INDIA_CENTER, zoom = 5 } = {}) {
    const map = L.map(element, { zoomControl: zoomControl === true }).setView(center, zoom);
    L.tileLayer(TILE_URL, { maxZoom: 19, attribution: TILE_ATTRIBUTION }).addTo(map);
    if (zoomControl === "custom") L.control.zoom({ position: zoomPosition }).addTo(map);
    // Fix tile sizing when the map sits inside a grid/card that sizes after mount.
    map._anSizeTimer = setTimeout(() => { if (!map._anRemoved) map.invalidateSize({ animate: false, pan: false }); }, 250);
    return map;
}

/**
 * Safely removes a map. Plain map.remove() during a zoom/fly animation leaves Leaflet
 * timers running against the deleted map, which crashes with "_leaflet_pos" when you
 * leave the page quickly. This stops animations and timers first.
 */
export function destroyMap(map) {
    if (!map || map._anRemoved) return;
    map._anRemoved = true;
    clearTimeout(map._anSizeTimer);
    try { map.stop(); } catch { /* not animating */ }
    map.off();
    map._onZoomTransitionEnd = () => {};
    map._onPanTransitionEnd = () => {};
    map._catchTransitionEnd = () => {};
    try { map.remove(); } catch { /* already gone */ }
}

export function divIcon(html, size, anchor, popupAnchor) {
    return L.divIcon({ className: "", html, iconSize: size, iconAnchor: anchor, popupAnchor });
}

export function escapeHTML(value) {
    return String(value ?? "").replace(/[&<>"']/g, char => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#039;" }[char]));
}
