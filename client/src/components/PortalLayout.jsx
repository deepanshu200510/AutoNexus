import { createContext, useContext, useEffect, useRef, useState } from "react";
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
// Where "Account settings" lives for this area, plus any extra links for the profile menu.
const AreaContext = createContext({ accountPath: null, menuLinks: [] });

export function Avatar({ user, className = "pt-avatar" }) {
    return <div className={className}>{user && user.avatar ? <img src={user.avatar} alt="" referrerPolicy="no-referrer" /> : initials(user ? user.name : "")}</div>;
}

const isActiveFor = pathname => item => (item.exact ? pathname === item.to : pathname === item.to || pathname.startsWith(`${item.to}/`));

/**
 * Shell for the mechanic and admin areas: sidebar (desktop) / bottom bar with
 * a "More" sheet (mobile), and the page content. Pages render <PortalHeader>.
 */
function PortalShell({ nav, areaLabel }) {
    usePageStyles(portalCss, { bodyClass: "portal-page" });
    const { user, logout } = useAuth();
    const { accountPath } = useContext(AreaContext);
    const navigate = useNavigate();
    const { pathname } = useLocation();
    const [moreOpen, setMoreOpen] = useState(false);

    const items = nav.filter(Boolean);
    const isActive = isActiveFor(pathname);
    // Phones show up to 4 main items; the rest go in the "More" sheet.
    const flagged = items.filter(i => i.mobile);
    const primary = (flagged.length ? flagged : items).slice(0, 4);
    const rest = items.filter(i => !primary.includes(i));
    const moreActive = rest.some(isActive) || (accountPath && pathname.startsWith(accountPath));
    const moreBadge = rest.reduce((sum, i) => sum + (Number(i.badge) || 0), 0);

    useEffect(() => setMoreOpen(false), [pathname]);
    useEffect(() => {
        if (!moreOpen) return undefined;
        const onKey = e => e.key === "Escape" && setMoreOpen(false);
        document.addEventListener("keydown", onKey);
        return () => document.removeEventListener("keydown", onKey);
    }, [moreOpen]);

    const doLogout = () => {
        logout();
        navigate("/login", { replace: true });
    };

    const navButton = (item, extraClass = "") => (
        <button type="button" className={`${isActive(item) ? "active" : ""} ${extraClass}`.trim()} onClick={() => navigate(item.to)} aria-current={isActive(item) ? "page" : undefined}>
            <i className={`fas ${item.icon}`} />
            <span>{item.mobileLabel && extraClass === "m" ? item.mobileLabel : item.label}</span>
            {item.badge ? <span className="pt-nav-badge">{item.badge}</span> : null}
        </button>
    );

    return (
        <>
            <aside className="pt-sidebar">
                <div className="pt-brand">
                    <i className="fa-solid fa-car-side" />
                    <div><strong>AutoNexus</strong><small>{areaLabel}</small></div>
                </div>
                <ul className="pt-nav">
                    {items.map(item => <li key={item.to}>{navButton(item)}</li>)}
                </ul>
                <div className="pt-sidebar-foot">
                    <button type="button" className="pt-user" onClick={() => accountPath && navigate(accountPath)} title={accountPath ? "Account settings" : undefined}>
                        <Avatar user={user} />
                        <div><strong>{user.name}</strong><small>{user.role}</small></div>
                        {accountPath && <i className="fas fa-gear" />}
                    </button>
                </div>
            </aside>

            {/* Phones: 4 main items + More */}
            <nav className="pt-bottom-nav" aria-label="Main">
                {primary.map(item => <div key={item.to}>{navButton(item, "m")}</div>)}
                {rest.length > 0 && (
                    <div>
                        <button type="button" className={moreActive || moreOpen ? "active" : ""} onClick={() => setMoreOpen(o => !o)} aria-expanded={moreOpen} aria-haspopup="dialog">
                            <i className="fas fa-grip" /><span>More</span>
                            {moreBadge ? <span className="pt-nav-badge">{moreBadge}</span> : null}
                        </button>
                    </div>
                )}
            </nav>
            {moreOpen && (
                <div className="pt-sheet-wrap" onClick={() => setMoreOpen(false)}>
                    <div className="pt-sheet" role="dialog" aria-label="More pages" onClick={e => e.stopPropagation()}>
                        <div className="pt-sheet-head">
                            <Avatar user={user} />
                            <div><strong>{user.name}</strong><small>{areaLabel}</small></div>
                            <button type="button" className="pt-icon-btn sm" onClick={() => setMoreOpen(false)} aria-label="Close"><i className="fas fa-xmark" /></button>
                        </div>
                        <div className="pt-sheet-grid">
                            {rest.map(item => (
                                <button type="button" key={item.to} className={isActive(item) ? "active" : ""} onClick={() => navigate(item.to)}>
                                    <i className={`fas ${item.icon}`} /><span>{item.label}</span>
                                    {item.badge ? <span className="pt-nav-badge">{item.badge}</span> : null}
                                </button>
                            ))}
                            {accountPath && !items.some(i => i.to === accountPath) && (
                                <button type="button" className={pathname.startsWith(accountPath) ? "active" : ""} onClick={() => navigate(accountPath)}><i className="fas fa-user-gear" /><span>Account</span></button>
                            )}
                            <button type="button" className="danger" onClick={doLogout}><i className="fas fa-right-from-bracket" /><span>Logout</span></button>
                        </div>
                    </div>
                </div>
            )}

            <main className="pt-main">
                <Outlet />
            </main>
        </>
    );
}

export default function PortalLayout({ role, nav, areaLabel, headerExtra = null, accountPath = null, menuLinks = [] }) {
    return (
        <RequireRole role={role}>
            <NotificationProvider>
                <AreaContext.Provider value={{ accountPath, menuLinks }}>
                    <HeaderExtraContext.Provider value={headerExtra}>
                        <PortalShell nav={nav} areaLabel={areaLabel} />
                    </HeaderExtraContext.Provider>
                </AreaContext.Provider>
            </NotificationProvider>
        </RequireRole>
    );
}

/** Avatar button in the top-right corner with a small account menu. */
function ProfileMenu() {
    const { user, logout } = useAuth();
    const { theme, toggleTheme } = useTheme();
    const { accountPath, menuLinks } = useContext(AreaContext);
    const navigate = useNavigate();
    const { pathname } = useLocation();
    const [open, setOpen] = useState(false);
    const ref = useRef(null);

    useEffect(() => setOpen(false), [pathname]);
    useEffect(() => {
        if (!open) return undefined;
        const onDown = e => ref.current && !ref.current.contains(e.target) && setOpen(false);
        const onKey = e => e.key === "Escape" && setOpen(false);
        document.addEventListener("mousedown", onDown);
        document.addEventListener("keydown", onKey);
        return () => {
            document.removeEventListener("mousedown", onDown);
            document.removeEventListener("keydown", onKey);
        };
    }, [open]);

    if (!user) return null;
    const go = to => { setOpen(false); navigate(to); };
    const doLogout = () => { logout(); navigate("/login", { replace: true }); };

    return (
        <div className="pt-profile" ref={ref}>
            <button type="button" className="pt-avatar-btn" onClick={() => setOpen(o => !o)} aria-haspopup="menu" aria-expanded={open} aria-label="Account menu" title={user.name}>
                <Avatar user={user} className="pt-avatar" />
            </button>
            {open && (
                <div className="pt-menu" role="menu">
                    <div className="pt-menu-head">
                        <Avatar user={user} className="pt-avatar lg" />
                        <div>
                            <strong>{user.name}</strong>
                            <small>{user.email}</small>
                            <span className="pt-role-chip">{user.role === "admin" ? "Administrator" : user.role === "mechanic" ? "Mechanic partner" : "Customer"}</span>
                        </div>
                    </div>
                    {accountPath && <button type="button" role="menuitem" onClick={() => go(accountPath)}><i className="fas fa-user-gear" /> Account settings</button>}
                    {menuLinks.map(link => <button type="button" role="menuitem" key={link.to} onClick={() => go(link.to)}><i className={`fas ${link.icon}`} /> {link.label}</button>)}
                    <button type="button" role="menuitem" onClick={toggleTheme}>
                        <i className={`fas ${theme === "light" ? "fa-moon" : "fa-sun"}`} /> {theme === "light" ? "Dark mode" : "Light mode"}
                    </button>
                    <button type="button" role="menuitem" className="danger" onClick={doLogout}><i className="fas fa-right-from-bracket" /> Log out</button>
                </div>
            )}
        </div>
    );
}

/**
 * Page title row. The right side is the same on every page: [area extra] bell, theme, profile.
 * Page-specific controls (search, export, refresh, add…) go in `children` and are shown in a
 * toolbar row under the title, so they never squeeze the header buttons.
 */
export function PortalHeader({ eyebrow, title, subtitle, children }) {
    const { count, open } = useNotifications();
    const { theme, toggleTheme } = useTheme();
    const extra = useContext(HeaderExtraContext);
    const hasTools = Array.isArray(children) ? children.some(Boolean) : Boolean(children);
    return (
        <header className="pt-topbar">
            <div className="pt-topbar-main">
                <div className="pt-heading">
                    {eyebrow && <span className="pt-eyebrow">{eyebrow}</span>}
                    <h1 className="pt-title">{title}</h1>
                    {subtitle && <p className="pt-subtitle">{subtitle}</p>}
                </div>
                <div className="pt-top-actions">
                    {extra}
                    <button type="button" className="pt-icon-btn" onClick={open} aria-label={`Notifications (${count})`} title="Notifications">
                        <i className="fas fa-bell" />{count ? <b>{count > 99 ? "99+" : count}</b> : null}
                    </button>
                    <button type="button" className="pt-icon-btn" onClick={toggleTheme} title="Toggle theme" aria-label="Toggle theme">
                        <i className={`fas ${theme === "light" ? "fa-sun" : "fa-moon"}`} />
                    </button>
                    <ProfileMenu />
                </div>
            </div>
            {hasTools && <div className="pt-toolbar">{children}</div>}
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
