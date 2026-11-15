import { useEffect, useRef, useState } from "react";
import { createMap, destroyMap, divIcon, L } from "../lib/map";
import { getUserLocation, INDIA_CENTER } from "../lib/location";
import { api } from "../api/client";

/**
 * Click (or drag the pin) to set a location. Calls onChange({ lat, lng, address?, city? });
 * the address comes from OpenStreetMap's reverse-geocoding API via our server.
 */
export default function MapPicker({ lat, lng, onChange, height = 300, hint = "Click on the map to drop a pin on your garage." }) {
    const element = useRef(null);
    const mapRef = useRef(null);
    const marker = useRef(null);
    const changeRef = useRef(onChange);
    const [status, setStatus] = useState("");
    changeRef.current = onChange;

    const place = async (nextLat, nextLng, { fly = true, lookup = true } = {}) => {
        const map = mapRef.current;
        if (!map) return;
        if (!marker.current) {
            marker.current = L.marker([nextLat, nextLng], { draggable: true, icon: divIcon('<div class="pt-map-pin"></div>', [22, 22], [11, 22]) }).addTo(map);
            marker.current.on("dragend", () => {
                const p = marker.current.getLatLng();
                place(p.lat, p.lng, { fly: false });
            });
        } else {
            marker.current.setLatLng([nextLat, nextLng]);
        }
        if (fly) map.setView([nextLat, nextLng], Math.max(map.getZoom(), 15));
        const base = { lat: Number(nextLat.toFixed(6)), lng: Number(nextLng.toFixed(6)) };
        changeRef.current(base);
        if (!lookup) return;
        setStatus("Looking up address…");
        try {
            const info = await api("/geocode/reverse", { query: base });
            changeRef.current({ ...base, address: info.address, city: info.city });
            setStatus("");
        } catch {
            setStatus("Pin saved. Couldn't look up the address — type it in below.");
        }
    };

    useEffect(() => {
        const hasPin = Number.isFinite(lat) && Number.isFinite(lng);
        const map = createMap(element.current, { zoomControl: true, center: hasPin ? [lat, lng] : INDIA_CENTER, zoom: hasPin ? 15 : 5 });
        mapRef.current = map;
        if (hasPin) place(lat, lng, { fly: false, lookup: false });
        map.on("click", e => place(e.latlng.lat, e.latlng.lng, { fly: false }));
        return () => {
            mapRef.current = null;
            marker.current = null;
            destroyMap(map);
        };
    }, []); // eslint-disable-line react-hooks/exhaustive-deps

    const useMine = () => {
        setStatus("Detecting your location…");
        getUserLocation({ force: true })
            .then(p => place(p.lat, p.lng))
            .catch(() => setStatus("Location permission denied. Click on the map instead."));
    };

    return (
        <div>
            <div className="pt-map" ref={element} style={{ height }} />
            <div className="pt-row mt-1">
                <button type="button" className="pt-btn sm" onClick={useMine}><i className="fas fa-crosshairs" /> Use my current location</button>
                <span className="pt-help">{status || (Number.isFinite(lat) ? `Pin: ${lat.toFixed(5)}, ${lng.toFixed(5)} — drag it to adjust.` : hint)}</span>
            </div>
        </div>
    );
}
