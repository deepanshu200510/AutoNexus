import { useEffect } from "react";
import { Navigate, Outlet, useLocation, useNavigate } from "react-router-dom";
import Sidebar from "./Sidebar";
import { homePathFor, useAuth } from "../context/AuthContext";
import { NotificationProvider } from "../context/NotificationContext";
import useReminderAlerts from "../hooks/useReminderAlerts";

export function BootScreen() {
    return <div className="an-boot">AUTONEXUS</div>;
}

/**
 * Route guard used by all three areas (customer, mechanic, admin):
 * signed in? -> right role? -> (customers) profile complete?
 * Anyone in the wrong area is sent to their own home page.
 */
export function RequireRole({ role, children }) {
    const { user, loading } = useAuth();
    const location = useLocation();
    const navigate = useNavigate();

    useEffect(() => {
        const onIncomplete = () => navigate("/complete-profile", { replace: true });
        window.addEventListener("autonexus:profile-incomplete", onIncomplete);
        return () => window.removeEventListener("autonexus:profile-incomplete", onIncomplete);
    }, [navigate]);

    if (loading) return <BootScreen />;
    if (!user) return <Navigate to="/login" replace state={{ from: location.pathname }} />;
    if (user.role !== role) return <Navigate to={homePathFor(user)} replace />;
    if (role === "customer" && !user.profileComplete) return <Navigate to="/complete-profile" replace />;
    return children;
}

/** Customer area: original sidebar + pages + shared notification drawer. */
export default function AppLayout() {
    const { user } = useAuth();
    const { pathname } = useLocation();

    // The Dashboard was designed more compact than the other pages. Every other customer page gets
    // the "an-compact" scale (see theme.css section 7) so sizes match the Dashboard everywhere.
    useEffect(() => {
        const root = document.documentElement;
        root.classList.toggle("an-compact", !pathname.startsWith("/dashboard"));
        // Find Mechanics' own content was already Dashboard-sized; only scale the others.
        root.classList.toggle("an-scale", !pathname.startsWith("/dashboard") && !pathname.startsWith("/mechanics"));
        return () => root.classList.remove("an-compact", "an-scale");
    }, [pathname]);
    useReminderAlerts(Boolean(user) && user.role === "customer" && (!user.settings || user.settings.notifications !== false));

    return (
        <RequireRole role="customer">
            <NotificationProvider>
                <Sidebar />
                <Outlet />
            </NotificationProvider>
        </RequireRole>
    );
}

// For /login and /signup: already signed-in users go straight to their home page.
export function GuestOnly({ children }) {
    const { user, loading } = useAuth();
    const location = useLocation();
    if (loading) return <BootScreen />;
    if (user) {
        // Return to the page that asked them to sign in - if it belongs to their area.
        const from = location.state && location.state.from;
        const home = homePathFor(user);
        const areaOk = typeof from === "string" && from.startsWith("/") && (
            (user.role === "admin" && from.startsWith("/admin")) ||
            (user.role === "mechanic" && from.startsWith("/mechanic")) ||
            (user.role === "customer" && user.profileComplete && !from.startsWith("/admin") && !from.startsWith("/mechanic"))
        );
        return <Navigate to={areaOk ? from : home} replace />;
    }
    return children;
}
