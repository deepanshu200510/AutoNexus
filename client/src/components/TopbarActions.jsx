import { useEffect, useRef, useState } from "react";
import { useLocation, useNavigate } from "react-router-dom";
import { initials } from "../lib/format";
import { useNotifications } from "../context/NotificationContext";
import { useTheme } from "../context/ThemeContext";
import { useAuth } from "../context/AuthContext";

/*
 * Small building blocks for each page's top-right corner. The markup matches
 * the original pages exactly (the dashboard used buttons, the other pages
 * used divs), so their existing CSS keeps working.
 */

// <div class="notification"> used by every page except the dashboard.
export function NotificationBell() {
    const { count, open } = useNotifications();
    return (
        <div className="notification" id="notificationBtn" role="button" tabIndex={0} aria-label={`Notifications (${count})`}
            onClick={open} onKeyDown={e => (e.key === "Enter" || e.key === " ") && open()}>
            <i className="fas fa-bell" />
            <span id="notificationCount" className={count ? "" : "an-badge-hidden"}>{count}</span>
        </div>
    );
}

// Dashboard version (<button class="icon-btn">).
export function NotificationIconButton() {
    const { count, open } = useNotifications();
    return (
        <button className="icon-btn" id="notificationBtn" type="button" onClick={open} aria-label={`Notifications (${count})`}>
            <i className="fas fa-bell" />
            <b id="notificationCount" className={count ? "" : "an-badge-hidden"} style={{ display: count ? "inline-flex" : "none" }}>{count}</b>
        </button>
    );
}

export function ThemeButton() {
    const { theme, toggleTheme } = useTheme();
    return (
        <button className="icon-btn" id="themeBtn" type="button" title="Toggle theme" onClick={toggleTheme}>
            <i className={`fas ${theme === "light" ? "fa-sun" : "fa-moon"}`} />
        </button>
    );
}

/**
 * Top-right profile menu used on every customer page: photo (or initials) that opens
 * My Profile, My Bookings, light/dark mode and Log out. Same idea as the mechanic/admin menu.
 */
export function ProfileShortcut() {
    const navigate = useNavigate();
    const { pathname } = useLocation();
    const { user, logout } = useAuth();
    const { theme, toggleTheme } = useTheme();
    const [open, setOpen] = useState(false);
    const [top, setTop] = useState(null); // phones: the menu is pinned under the button, full width
    const ref = useRef(null);

    useEffect(() => setOpen(false), [pathname]);
    const toggle = () => {
        const rect = ref.current.getBoundingClientRect();
        setTop(window.innerWidth <= 600 ? Math.round(rect.bottom + 10) : null);
        setOpen(o => !o);
    };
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
    const face = user.avatar ? <img src={user.avatar} alt="" referrerPolicy="no-referrer" /> : <span>{initials(user.name)}</span>;
    const go = to => { setOpen(false); navigate(to); };
    const doLogout = () => { logout(); navigate("/login", { replace: true }); };

    return (
        <div className="an-umenu" ref={ref}>
            <button type="button" className="an-ubtn" id="profileMenuBtn" onClick={toggle} aria-haspopup="menu" aria-expanded={open} aria-label="Account menu" title={user.name}>
                {face}
            </button>
            {open && (
                <div className="an-udrop" role="menu" style={top !== null ? { top } : undefined}>
                    <div className="an-udrop-head">
                        <div className="an-ubtn lg" aria-hidden>{face}</div>
                        <div>
                            <strong>{user.name}</strong>
                            <small>{user.email}</small>
                            <span className="an-urole">Vehicle owner</span>
                        </div>
                    </div>
                    <button type="button" role="menuitem" onClick={() => go("/profile")}><i className="fas fa-user" /> My Profile</button>
                    <button type="button" role="menuitem" onClick={() => go("/bookings")}><i className="fas fa-calendar-check" /> My Bookings</button>
                    <button type="button" role="menuitemcheckbox" aria-checked={theme === "light"} className="an-utheme" onClick={toggleTheme}>
                        <i className={`fas ${theme === "light" ? "fa-sun" : "fa-moon"}`} /> {theme === "light" ? "Light mode" : "Dark mode"}
                        <span className={`an-uswitch${theme === "light" ? " on" : ""}`} aria-hidden><span /></span>
                    </button>
                    <button type="button" role="menuitem" className="danger" onClick={doLogout}><i className="fas fa-right-from-bracket" /> Log out</button>
                </div>
            )}
        </div>
    );
}

// The search pill in the top bar. It used to do nothing on most pages;
// now it drives the page's own search box.
export function TopSearch({ value, onChange, placeholder = "Search" }) {
    return (
        <div className="search-box">
            <i className="fas fa-search" />
            <input id="globalSearch" type="text" placeholder={placeholder} value={value} onChange={e => onChange(e.target.value)} />
        </div>
    );
}
