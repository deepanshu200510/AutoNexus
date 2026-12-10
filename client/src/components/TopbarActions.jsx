import { useNavigate } from "react-router-dom";
import { useNotifications } from "../context/NotificationContext";
import { useTheme } from "../context/ThemeContext";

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

export function ProfileShortcut({ className = "profile" }) {
    const navigate = useNavigate();
    return (
        <div className={className} role="link" tabIndex={0} aria-label="My profile"
            onClick={() => navigate("/profile")} onKeyDown={e => e.key === "Enter" && navigate("/profile")}>
            <i className="fas fa-user-circle" />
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
