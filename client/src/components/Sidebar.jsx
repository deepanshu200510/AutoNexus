import { useLocation, useNavigate } from "react-router-dom";
import { useAuth } from "../context/AuthContext";

export const NAV_ITEMS = [
    { to: "/dashboard", icon: "fa-house", label: "Dashboard" },
    { to: "/vehicles", icon: "fa-car", label: "My Vehicles" },
    { to: "/documents", icon: "fa-folder-open", label: "Documents" },
    { to: "/mechanics", icon: "fa-screwdriver-wrench", label: "Find Mechanics" },
    { to: "/bookings", icon: "fa-calendar-check", label: "My Bookings" },
    { to: "/reminders", icon: "fa-bell", label: "Reminders" },
    { to: "/sos", icon: "fa-triangle-exclamation", label: "Emergency SOS" },
    { to: "/assistant", icon: "fa-robot", label: "AI Assistant" },
    { to: "/profile", icon: "fa-user", label: "My Profile" }
];

// Same markup as the old <aside class="sidebar"> so every page's CSS applies unchanged.
export default function Sidebar() {
    const navigate = useNavigate();
    const { pathname } = useLocation();
    const { logout } = useAuth();

    const go = to => navigate(to);
    const onKey = (event, action) => {
        if (event.key === "Enter" || event.key === " ") {
            event.preventDefault();
            action();
        }
    };

    const handleLogout = () => {
        logout();
        navigate("/login", { replace: true });
    };

    return (
        <aside className="sidebar">
            <div className="logo">
                <i className="fa-solid fa-car-side" />
                <h2>AutoNexus</h2>
            </div>
            <ul>
                {NAV_ITEMS.map(item => (
                    <li
                        key={item.to}
                        className={pathname.startsWith(item.to) ? "active" : ""}
                        onClick={() => go(item.to)}
                        onKeyDown={event => onKey(event, () => go(item.to))}
                        role="link"
                        tabIndex={0}
                        aria-current={pathname.startsWith(item.to) ? "page" : undefined}
                    >
                        <i className={`fas ${item.icon}`} />
                        <span>{item.label}</span>
                    </li>
                ))}
                <li onClick={handleLogout} onKeyDown={event => onKey(event, handleLogout)} role="button" tabIndex={0}>
                    <i className="fas fa-right-from-bracket" />
                    <span>Logout</span>
                </li>
            </ul>
        </aside>
    );
}
