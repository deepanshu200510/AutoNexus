import { createContext, useCallback, useContext, useEffect, useState } from "react";
import { Navigate } from "react-router-dom";
import PortalLayout from "../../components/PortalLayout";
import { api } from "../../api/client";
import { useAuth } from "../../context/AuthContext";
import { BootScreen } from "../../components/AppLayout";

/* Holds the mechanic's garage for every mechanic page. */
const GarageContext = createContext(null);
export const useGarage = () => useContext(GarageContext);

function useMechanicData(enabled) {
    const [garage, setGarage] = useState(undefined); // undefined = loading, null = none yet
    const [badges, setBadges] = useState({ requests: 0, sos: 0 });

    const reload = useCallback(async () => {
        try {
            const data = await api("/mechanic/garage");
            setGarage(data.garage);
            return data.garage;
        } catch {
            setGarage(null);
            return null;
        }
    }, []);

    const refreshBadges = useCallback(async () => {
        try {
            const [req, sos] = await Promise.all([api("/mechanic/bookings", { query: { scope: "requests" } }), api("/mechanic/sos")]);
            setBadges({
                requests: req.bookings.filter(b => b.status === "Requested").length,
                sos: sos.nearby.length + sos.mine.filter(e => e.status === "Assigned").length
            });
        } catch {
            /* not approved yet */
        }
    }, []);

    useEffect(() => {
        if (!enabled) return undefined;
        reload();
        const onChange = () => {
            reload();
            refreshBadges();
        };
        window.addEventListener("autonexus:data-updated", onChange);
        window.addEventListener("focus", onChange);
        return () => {
            window.removeEventListener("autonexus:data-updated", onChange);
            window.removeEventListener("focus", onChange);
        };
    }, [enabled, reload, refreshBadges]);

    const approved = garage && garage.approvalStatus === "approved";
    useEffect(() => {
        if (!approved) return undefined;
        refreshBadges();
        const timer = setInterval(refreshBadges, 30000);
        return () => clearInterval(timer);
    }, [approved, refreshBadges]);

    return { garage, setGarage, reload, badges, refreshBadges };
}

export default function MechanicArea() {
    const { user } = useAuth();
    const data = useMechanicData(Boolean(user) && user.role === "mechanic");
    const approved = data.garage && data.garage.approvalStatus === "approved";

    const nav = approved
        ? [
            { to: "/mechanic", icon: "fa-gauge-high", label: "Overview", exact: true },
            { to: "/mechanic/requests", icon: "fa-inbox", label: "Requests", badge: data.badges.requests },
            { to: "/mechanic/schedule", icon: "fa-calendar-check", label: "Schedule" },
            { to: "/mechanic/sos", icon: "fa-triangle-exclamation", label: "SOS alerts", badge: data.badges.sos },
            { to: "/mechanic/services", icon: "fa-screwdriver-wrench", label: "Services" },
            { to: "/mechanic/availability", icon: "fa-clock", label: "Hours & status" },
            { to: "/mechanic/customers", icon: "fa-users", label: "Customers" },
            { to: "/mechanic/reviews", icon: "fa-star", label: "Reviews" },
            { to: "/mechanic/profile", icon: "fa-store", label: "Garage profile" }
        ]
        : [{ to: "/mechanic", icon: "fa-store", label: "My application", exact: true }];

    return (
        <GarageContext.Provider value={data}>
            <PortalLayout role="mechanic" nav={nav} areaLabel="Garage partner" />
        </GarageContext.Provider>
    );
}

// Pages that need an approved garage send everyone else back to /mechanic.
export function ApprovedOnly({ children }) {
    const { garage } = useGarage();
    if (garage === undefined) return <BootScreen />;
    if (!garage || garage.approvalStatus !== "approved") return <Navigate to="/mechanic" replace />;
    return children;
}
