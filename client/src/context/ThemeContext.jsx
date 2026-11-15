import { createContext, useCallback, useContext, useEffect, useState } from "react";
import { api, getToken } from "../api/client";

const THEME_KEY = "autonexus_theme";

// Applies the theme to <html> and remembers it for the pre-paint script in index.html.
export function applyTheme(theme) {
    const value = theme === "light" ? "light" : "dark";
    document.documentElement.classList.toggle("light", value === "light");
    try { localStorage.setItem(THEME_KEY, value); } catch { /* ignore */ }
    window.dispatchEvent(new CustomEvent("autonexus:theme", { detail: value }));
    return value;
}

const ThemeContext = createContext({ theme: "dark", toggleTheme: () => {} });

export function ThemeProvider({ children }) {
    const [theme, setTheme] = useState(() => (document.documentElement.classList.contains("light") ? "light" : "dark"));

    useEffect(() => {
        const onTheme = event => setTheme(event.detail);
        // Keep other open tabs in sync.
        const onStorage = event => {
            if (event.key === THEME_KEY && event.newValue) {
                document.documentElement.classList.toggle("light", event.newValue === "light");
                setTheme(event.newValue);
            }
        };
        window.addEventListener("autonexus:theme", onTheme);
        window.addEventListener("storage", onStorage);
        return () => {
            window.removeEventListener("autonexus:theme", onTheme);
            window.removeEventListener("storage", onStorage);
        };
    }, []);

    const toggleTheme = useCallback(() => {
        const next = applyTheme(document.documentElement.classList.contains("light") ? "dark" : "light");
        // Saved on the account too, so it follows the user to other devices.
        if (getToken()) api("/auth/me/settings", { method: "PATCH", body: { theme: next } }).catch(() => {});
    }, []);

    return <ThemeContext.Provider value={{ theme, toggleTheme }}>{children}</ThemeContext.Provider>;
}

export const useTheme = () => useContext(ThemeContext);
