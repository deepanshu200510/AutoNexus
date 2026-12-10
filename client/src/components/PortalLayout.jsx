import { createContext, useContext } from "react";
import { Outlet, useLocation, useNavigate } from "react-router-dom";
import usePageStyles from "../hooks/usePageStyles";
import portalCss from "../styles/pages/portal.css?inline";
import { RequireRole } from "./AppLayout";
import { useAuth } from "../context/AuthContext";
import { NotificationProvider, useNotifications } from "../context/NotificationContext";
import { useTheme } from "../context/ThemeContext";
import { initials } from "../lib/format";

// Lets an area add something to every page header (e.g. the mechanic's online/offline switch).
const HeaderExtraContext = createContext(null);

/**
 * Shell for the mechanic and admin areas: sidebar (desktop) / bottom bar
 * (mobile), and the page content. Pages render <PortalHeader> themselves.
 */
function PortalShell({ nav, areaLabel }) {
    usePageStyles(portalCss, { bodyClass: "portal-page" });
    const { user, logout } = useAuth();
    const navigate = useNavigate();
    const { pathname } = useLocation();

    const isActive = item => (item.exact ? pathname === item.to : pathname === item.to || pathname.startsWith(`${item.to}/`));
    const doLogout = () => {
        logout();
        navigate("/login", { replace: true });
    };

    return (
        <>
            <aside className="pt-sidebar">
                <div className="pt-brand">
                    <i className="fa-solid fa-car-side" />
                    <div><strong>AutoNexus</strong><small>{areaLabel}</small></div>
                </div>
                <ul className="pt-nav">
                    {nav.filter(Boolean).map(item => (
                        <li key={item.to}>
                            <button type="button" className={isActive(item) ? "active" : ""} onClick={() => navigate(item.to)} aria-current={isActive(item) ? "page" : undefined}>
                                <i className={`fas ${item.icon}`} />
                                <span>{item.label}</span>
                                {item.badge ? <span className="pt-nav-badge">{item.badge}</span> : null}
                            </button>
                        </li>
                    ))}
                    <li className="pt-nav-logout-mobile">
                        <button type="button" onClick={doLogout}><i className="fas fa-right-from-bracket" /><span>Logout</span></button>
                    </li>
                </ul>
                <div className="pt-sidebar-foot">
                    <div className="pt-user">
                        <div className="pt-avatar">{user.avatar ? <img src={user.avatar} alt="" referrerPolicy="no-referrer" /> : initials(user.name)}</div>
                        <div><strong>{user.name}</strong><small>{user.role}</small></div>
                    </div>
                </div>
            </aside>
            <main className="pt-main">
                <Outlet />
            </main>
        </>
    );
}

export default function PortalLayout({ role, nav, areaLabel, headerExtra = null }) {
    return (
        <RequireRole role={role}>
            <NotificationProvider>
                <HeaderExtraContext.Provider value={headerExtra}>
                    <PortalShell nav={nav} areaLabel={areaLabel} />
                </HeaderExtraContext.Provider>
            </NotificationProvider>
        </RequireRole>
    );
}

/** Page title row with the bell and theme buttons. */
export function PortalHeader({ eyebrow, title, subtitle, children }) {
    const { count, open } = useNotifications();
    const { theme, toggleTheme } = useTheme();
    const extra = useContext(HeaderExtraContext);
    return (
        <header className="pt-topbar">
            <div>
                {eyebrow && <span className="pt-eyebrow">{eyebrow}</span>}
                <h1 className="pt-title">{title}</h1>
                {subtitle && <p className="pt-subtitle">{subtitle}</p>}
            </div>
            <div className="pt-top-actions">
                {children}
                {extra}
                <button type="button" className="pt-icon-btn" onClick={open} aria-label={`Notifications (${count})`}>
                    <i className="fas fa-bell" />{count ? <b>{count}</b> : null}
                </button>
                <button type="button" className="pt-icon-btn" onClick={toggleTheme} title="Toggle theme" aria-label="Toggle theme">
                    <i className={`fas ${theme === "light" ? "fa-sun" : "fa-moon"}`} />
                </button>
            </div>
        </header>
    );
}

export function StatusBadge({ status, label }) {
    const key = String(status || "").toLowerCase().replace(/\s+/g, "");
    return <span className={`an-status an-status-${key}`}>{label || STATUS_LABELS[status] || status}</span>;
}

export const STATUS_LABELS = {
    Requested: "Requested",
    TimeProposed: "New time proposed",
    Accepted: "Accepted",
    OnTheWay: "On the way",
    InProgress: "In progress",
    Completed: "Completed",
    Rejected: "Rejected",
    Expired: "Expired",
    Cancelled: "Cancelled",
    pending: "Pending review",
    approved: "Approved",
    rejected: "Rejected",
    suspended: "Suspended",
    Searching: "Searching",
    Assigned: "Help assigned",
    Resolved: "Resolved",
    open: "Open",
    closed_now: "Closed now",
    temporarily_closed: "Temporarily closed",
    permanently_closed: "Permanently closed",
    active: "Active",
    blocked: "Blocked"
};
