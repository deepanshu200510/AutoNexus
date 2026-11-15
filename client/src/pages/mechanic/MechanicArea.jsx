import { createContext, useCallback, useContext, useEffect, useState } from "react";
import { Navigate, useNavigate } from "react-router-dom";
import PortalLayout, { PortalHeader, StatusBadge } from "../../components/PortalLayout";
import { api, emitDataChanged } from "../../api/client";
import { useAuth } from "../../context/AuthContext";
import { useToast } from "../../context/ToastContext";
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

/** One-click Online / Offline switch shown in every mechanic page header. */
function OnlineSwitch({ garage, setGarage }) {
    const toast = useToast();
    const [busy, setBusy] = useState(false);
    if (!garage || garage.approvalStatus === "suspended") return null;
    if (garage.availability === "permanently_closed") return <span className="pt-online off" title="Reopen from Hours & status"><i className="fas fa-door-closed" /> Closed</span>;
    const until = garage.availability === "temporarily_closed" && garage.closedUntil && new Date(garage.closedUntil) > new Date() ? new Date(garage.closedUntil) : null;
    const online = garage.availability === "open" || (garage.availability === "temporarily_closed" && garage.closedUntil && !until);

    const flip = async () => {
        setBusy(true);
        try {
            const body = online ? { availability: "temporarily_closed", untilReopened: true } : { availability: "open" };
            const data = await api("/mechanic/availability", { method: "PATCH", body });
            setGarage(data.garage);
            toast(`${data.message}${data.affected ? ` ${data.affected} pending request(s) were declined.` : ""}`);
            emitDataChanged();
        } catch (err) {
            toast(err.message, true);
        } finally {
            setBusy(false);
        }
    };

    return (
        <button type="button" className={`pt-online ${online ? "on" : "off"}`} onClick={flip} disabled={busy} role="switch" aria-checked={online}
            title={online ? "You're taking bookings. Click to go offline." : "You're not taking bookings. Click to go online."}>
            <span className="dot" />
            {online ? "Online" : until ? `Closed till ${until.toLocaleDateString("en-IN", { day: "2-digit", month: "short" })}` : "Offline"}
            <span className="track"><span /></span>
        </button>
    );
}

export default function MechanicArea() {
    const { user } = useAuth();
    const data = useMechanicData(Boolean(user) && user.role === "mechanic");
    const g = data.garage;
    const status = g ? g.approvalStatus : null;
    const name = g && !g.offersWorkshop ? "My profile" : "Garage profile";

    let nav;
    if (!g) nav = [{ to: "/mechanic", icon: "fa-id-card", label: "Register", exact: true }];
    else if (status === "suspended") nav = [{ to: "/mechanic", icon: "fa-ban", label: "Account status", exact: true }];
    else {
        nav = [
            { to: "/mechanic", icon: "fa-gauge-high", label: "Overview", exact: true, mobile: true },
            { to: "/mechanic/requests", icon: "fa-inbox", label: "Requests", badge: data.badges.requests, mobile: true },
            { to: "/mechanic/schedule", icon: "fa-calendar-check", label: "Schedule", mobile: true },
            { to: "/mechanic/calendar", icon: "fa-calendar-days", label: "Calendar" },
            { to: "/mechanic/map", icon: "fa-map-location-dot", label: "Jobs map" },
            { to: "/mechanic/sos", icon: "fa-triangle-exclamation", label: "SOS alerts", mobileLabel: "SOS", badge: data.badges.sos, mobile: true },
            { to: "/mechanic/services", icon: "fa-screwdriver-wrench", label: "Services" },
            { to: "/mechanic/availability", icon: "fa-clock", label: "Hours & status" },
            { to: "/mechanic/earnings", icon: "fa-indian-rupee-sign", label: "Earnings" },
            { to: "/mechanic/customers", icon: "fa-users", label: "Customers" },
            { to: "/mechanic/reviews", icon: "fa-star", label: "Reviews" },
            { to: "/mechanic/profile", icon: g.offersWorkshop ? "fa-store" : "fa-id-badge", label: name }
        ];
    }

    return (
        <GarageContext.Provider value={data}>
            <PortalLayout role="mechanic" nav={nav} areaLabel={g && !g.offersWorkshop ? "Mechanic partner" : "Garage partner"}
                headerExtra={g ? <OnlineSwitch garage={g} setGarage={data.setGarage} /> : null}
                accountPath="/mechanic/account"
                menuLinks={g && status !== "suspended" ? [{ to: "/mechanic/profile", icon: g.offersWorkshop ? "fa-store" : "fa-id-badge", label: name }] : []} />
        </GarageContext.Provider>
    );
}

/** Set-up pages (services, hours, earnings, profile): available as soon as you've registered. */
export function HasGarage({ children }) {
    const { garage } = useGarage();
    if (garage === undefined) return <BootScreen />;
    if (!garage || garage.approvalStatus === "suspended") return <Navigate to="/mechanic" replace />;
    return children;
}

/** Booking pages: explain what's coming instead of bouncing pending mechanics away. */
export function ApprovedOnly({ children, title = "This page", icon = "fa-lock" }) {
    const { garage } = useGarage();
    const navigate = useNavigate();
    if (garage === undefined) return <BootScreen />;
    if (!garage || garage.approvalStatus === "suspended") return <Navigate to="/mechanic" replace />;
    if (garage.approvalStatus !== "approved") {
        return (
            <>
                <PortalHeader eyebrow="Waiting for approval" title={title} />
                <div className="pt-status-screen">
                    <div className="big-icon"><i className={`fas ${icon}`} /></div>
                    <h1>Unlocks once you're approved</h1>
                    <p>Customers can't see or book you until the AutoNexus team approves your registration. Use this time to get set up, so you're ready the moment you go live.</p>
                    <p><StatusBadge status={garage.approvalStatus} /></p>
                    <div className="pt-row" style={{ justifyContent: "center" }}>
                        <button type="button" className="pt-btn primary" onClick={() => navigate("/mechanic/services")}><i className="fas fa-screwdriver-wrench" /> Add services</button>
                        <button type="button" className="pt-btn" onClick={() => navigate("/mechanic/availability")}><i className="fas fa-clock" /> Set hours</button>
                    </div>
                </div>
            </>
        );
    }
    return children;
}
