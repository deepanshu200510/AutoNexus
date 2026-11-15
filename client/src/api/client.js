/**
 * Tiny fetch wrapper for the AutoNexus API.
 *
 * - Adds the login token to every request
 * - Sends JSON or multipart (FormData for file uploads)
 * - Throws an ApiError with the server's message on failure
 * - Signs the user out everywhere if the token is rejected (401)
 */

const TOKEN_KEY = "autonexus_token";
const API_BASE = `${(import.meta.env && import.meta.env.VITE_API_URL) || ""}/api`;

export class ApiError extends Error {
    constructor(message, status, data) {
        super(message);
        this.status = status;
        this.data = data || {};
        this.code = (data && data.code) || "";
        this.details = data && data.details;
    }
}

function storageGet(store, key) {
    try { return store.getItem(key); } catch { return null; }
}

export function getToken() {
    return storageGet(localStorage, TOKEN_KEY) || storageGet(sessionStorage, TOKEN_KEY);
}

// "Remember me" keeps the token in localStorage; otherwise it lasts for the tab session.
export function setToken(token, remember) {
    try {
        clearToken();
        (remember ? localStorage : sessionStorage).setItem(TOKEN_KEY, token);
    } catch {
        /* storage blocked - the session still works until the tab closes */
    }
}

export function clearToken() {
    try { localStorage.removeItem(TOKEN_KEY); } catch { /* ignore */ }
    try { sessionStorage.removeItem(TOKEN_KEY); } catch { /* ignore */ }
}

function buildQuery(query) {
    if (!query) return "";
    const params = new URLSearchParams();
    Object.entries(query).forEach(([key, value]) => {
        if (value !== undefined && value !== null && value !== "") params.append(key, value);
    });
    const text = params.toString();
    return text ? `?${text}` : "";
}

export async function api(path, { method = "GET", body, form, query, raw = false, signal } = {}) {
    const headers = {};
    const token = getToken();
    if (token) headers.Authorization = `Bearer ${token}`;

    let payload;
    if (form) {
        payload = form; // browser sets the multipart boundary itself
    } else if (body !== undefined) {
        headers["Content-Type"] = "application/json";
        payload = JSON.stringify(body);
    }

    let response;
    try {
        response = await fetch(`${API_BASE}${path}${buildQuery(query)}`, { method, headers, body: payload, signal });
    } catch (err) {
        if (err.name === "AbortError") throw err;
        throw new ApiError("Can't reach the AutoNexus server. Check that it's running and try again.", 0);
    }

    if (raw && response.ok) return response;

    let data = null;
    const type = response.headers.get("content-type") || "";
    if (type.includes("application/json")) {
        data = await response.json().catch(() => null);
    }

    if (!response.ok) {
        const blocked = response.status === 403 && data && data.code === "BLOCKED";
        if ((response.status === 401 || blocked) && token) {
            clearToken();
            window.dispatchEvent(new CustomEvent("autonexus:unauthorized", { detail: data && data.message }));
        }
        // Account needs its profile finished first (e.g. after Google sign-up)
        if (response.status === 403 && data && data.code === "PROFILE_INCOMPLETE") {
            window.dispatchEvent(new CustomEvent("autonexus:profile-incomplete"));
        }
        throw new ApiError((data && data.message) || `Request failed (${response.status})`, response.status, data);
    }
    return data;
}

// Minutes offset from UTC, so the server computes "due in N days" in the user's own time zone.
export const tzOffset = () => new Date().getTimezoneOffset();

// Lets other parts of the UI (notification bell, etc.) refresh after a change.
export function emitDataChanged(detail) {
    window.dispatchEvent(new CustomEvent("autonexus:data-updated", { detail }));
}

// Fetches an authenticated file (document preview / download) as a Blob.
export async function fetchBlob(path, query) {
    const response = await api(path, { raw: true, query });
    return response.blob();
}
