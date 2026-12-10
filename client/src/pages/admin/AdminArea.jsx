import { useCallback, useEffect, useState } from "react";
import PortalLayout from "../../components/PortalLayout";
import { api } from "../../api/client";
import { useAuth } from "../../context/AuthContext";

/** Admin area shell: sidebar with a live "pending applications" badge. */
export default function AdminArea() {
    const { user } = useAuth();
    const [pending, setPending] = useState(0);
    const [sos, setSos] = useState(0);

    const refresh = useCallback(async () => {
        try {
            const data = await api("/admin/stats");
            setPending(data.stats.pending);
            setSos(data.stats.activeSos);
        } catch {
            /* not an admin / signed out */
        }
    }, []);

    useEffect(() => {
        if (!user || user.role !== "admin") return undefined;
        refresh();
        window.addEventListener("autonexus:data-updated", refresh);
        const t = setInterval(refresh, 60000);
        return () => {
            window.removeEventListener("autonexus:data-updated", refresh);
            clearInterval(t);
        };
    }, [user, refresh]);

    const nav = [
        { to: "/admin", icon: "fa-gauge-high", label: "Overview", exact: true },
        { to: "/admin/applications", icon: "fa-file-signature", label: "Applications", badge: pending },
        { to: "/admin/garages", icon: "fa-store", label: "Garages & mechanics" },
        { to: "/admin/bookings", icon: "fa-receipt", label: "Bookings" },
        { to: "/admin/sos", icon: "fa-truck-medical", label: "SOS monitor", badge: sos },
        { to: "/admin/reviews", icon: "fa-star", label: "Reviews" },
        { to: "/admin/users", icon: "fa-users", label: "Users" },
        { to: "/admin/announce", icon: "fa-bullhorn", label: "Announcements" }
    ];

    return <PortalLayout role="admin" nav={nav} areaLabel="Admin panel" />;
}

