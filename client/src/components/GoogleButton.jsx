import { useEffect, useRef, useState } from "react";
import { api } from "../api/client";

/**
 * "Continue with Google" using Google Identity Services.
 * The button returns a signed credential (JWT); the SERVER verifies it with
 * Google before signing the user in - the browser is never trusted with that.
 */
let configPromise = null;
let scriptPromise = null;

function loadConfig() {
    if (!configPromise) configPromise = api("/auth/config").catch(() => ({ googleClientId: null }));
    return configPromise;
}

function loadScript() {
    if (window.google && window.google.accounts && window.google.accounts.id) return Promise.resolve();
    if (!scriptPromise) {
        scriptPromise = new Promise((resolve, reject) => {
            const script = document.createElement("script");
            script.src = "https://accounts.google.com/gsi/client";
            script.async = true;
            script.defer = true;
            script.onload = resolve;
            script.onerror = () => {
                scriptPromise = null;
                reject(new Error("Couldn't load Google sign-in."));
            };
            document.head.appendChild(script);
        });
    }
    return scriptPromise;
}

export default function GoogleButton({ onCredential, text = "continue_with", width = 320 }) {
    const holder = useRef(null);
    const callback = useRef(onCredential);
    const [state, setState] = useState("loading"); // loading | ready | off | error
    callback.current = onCredential;

    useEffect(() => {
        let cancelled = false;
        (async () => {
            const config = await loadConfig();
            if (cancelled) return;
            if (!config.googleClientId) {
                setState("off");
                return;
            }
            try {
                await loadScript();
            } catch {
                if (!cancelled) setState("error");
                return;
            }
            if (cancelled || !holder.current) return;
            window.google.accounts.id.initialize({
                client_id: config.googleClientId,
                callback: response => callback.current && callback.current(response.credential),
                ux_mode: "popup",
                auto_select: false
            });
            holder.current.innerHTML = "";
            window.google.accounts.id.renderButton(holder.current, {
                type: "standard",
                theme: document.documentElement.classList.contains("light") ? "outline" : "filled_black",
                size: "large",
                shape: "pill",
                text,
                width: Math.min(width, holder.current.offsetWidth || width)
            });
            setState("ready");
        })();
        return () => { cancelled = true; };
    }, [text, width]);

    if (state === "off") {
        return <p className="an-google-note">Google sign-in will appear here once it&apos;s configured on the server.</p>;
    }
    return (
        <>
            <div className="an-google" ref={holder} />
            {state === "error" && <p className="an-google-note">Couldn&apos;t load Google sign-in. Check your connection and refresh.</p>}
        </>
    );
}
