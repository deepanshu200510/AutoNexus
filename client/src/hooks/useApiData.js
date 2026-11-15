import { useCallback, useEffect, useRef, useState } from "react";
import { api } from "../api/client";

/**
 * Loads data from the API and reloads it when another part of the app
 * changes something ("autonexus:data-updated") or the tab regains focus.
 * This replaces the old 1-second localStorage polling loop.
 */
export default function useApiData(path, { query, initial = null, auto = true } = {}) {
    const [data, setData] = useState(initial);
    const [loading, setLoading] = useState(auto);
    const [error, setError] = useState(null);
    const queryKey = JSON.stringify(query || null);
    const mounted = useRef(true);

    const reload = useCallback(async () => {
        try {
            const result = await api(path, { query: queryKey === "null" ? undefined : JSON.parse(queryKey) });
            if (mounted.current) {
                setData(result);
                setError(null);
            }
            return result;
        } catch (err) {
            if (mounted.current) setError(err);
            return null;
        } finally {
            if (mounted.current) setLoading(false);
        }
    }, [path, queryKey]);

    useEffect(() => {
        mounted.current = true;
        if (auto) reload();
        const onChange = () => reload();
        window.addEventListener("autonexus:data-updated", onChange);
        window.addEventListener("focus", onChange);
        return () => {
            mounted.current = false;
            window.removeEventListener("autonexus:data-updated", onChange);
            window.removeEventListener("focus", onChange);
        };
    }, [reload, auto]);

    return { data, setData, loading, error, reload };
}
