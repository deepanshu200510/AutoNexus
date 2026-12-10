import { createContext, useCallback, useContext, useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { api, tzOffset } from "../api/client";

const NotificationContext = createContext({ count: 0, open: () => {}, refresh: () => {} });

/**
 * One notification list for the whole app (reminders due within 7 days,
 * documents expiring within 30 days, SOS events). Every page's bell shows
 * the same count and opens the same drawer.
 */
export function NotificationProvider({ children }) {
    const [items, setItems] = useState([]);
    const [isOpen, setIsOpen] = useState(false);

    const refresh = useCallback(async () => {
        try {
            const data = await api("/notifications", { query: { tz: tzOffset() } });
            setItems(data.notifications || []);
        } catch {
            /* the bell just keeps its last value */
        }
    }, []);

    useEffect(() => {
        refresh();
        const onChange = () => refresh();
        window.addEventListener("autonexus:data-updated", onChange);
        window.addEventListener("focus", onChange);
        const timer = setInterval(refresh, 60000);
        return () => {
            window.removeEventListener("autonexus:data-updated", onChange);
            window.removeEventListener("focus", onChange);
            clearInterval(timer);
        };
    }, [refresh]);

    useEffect(() => {
        if (!isOpen) return undefined;
        const onKey = event => event.key === "Escape" && setIsOpen(false);
        document.addEventListener("keydown", onKey);
        return () => document.removeEventListener("keydown", onKey);
    }, [isOpen]);

    const dismiss = async id => {
        setItems(list => list.filter(item => item.id !== id));
        await api(`/notifications/${id}/read`, { method: "PATCH" }).catch(refresh);
    };

    const dismissAll = async () => {
        setItems(list => list.filter(item => !item.dismissible));
        await api("/notifications/read-all", { method: "PATCH" }).catch(refresh);
    };

    const open = useCallback(() => {
        setIsOpen(true);
        refresh();
    }, [refresh]);

    const hasDismissible = items.some(item => item.dismissible);

    return (
        <NotificationContext.Provider value={{ count: items.length, open, refresh }}>
            {children}
            <aside id="autonexusSharedNotifications" className={isOpen ? "open" : ""} aria-hidden={!isOpen}>
                <div className="shared-notification-backdrop" onClick={() => setIsOpen(false)} />
                <div className="shared-notification-panel" role="dialog" aria-label="Notifications">
                    <div className="shared-notification-head">
                        <div>
                            <span className="section-label">LIVE</span>
                            <h2>Notifications</h2>
                        </div>
                        <button type="button" aria-label="Close notifications" onClick={() => setIsOpen(false)}>&times;</button>
                    </div>
                    <div id="sharedNotificationList">
                        {items.length ? items.map(n => (
                            <div className="shared-notification-item" key={n.key}>
                                {n.link ? (
                                    <Link to={n.link === "/profile" ? "/bookings" : n.link} onClick={() => setIsOpen(false)}>
                                        <strong>{n.title}</strong>
                                        <span>{n.type} • {n.detail}</span>
                                    </Link>
                                ) : (
                                    <div>
                                        <strong>{n.title}</strong>
                                        <span>{n.type} • {n.detail}</span>
                                    </div>
                                )}
                                {n.dismissible && <button type="button" onClick={() => dismiss(n.id)}>Dismiss</button>}
                            </div>
                        )) : <div className="shared-notification-empty">No notifications right now.</div>}
                    </div>
                    {hasDismissible && (
                        <div className="shared-notification-actions">
                            <button type="button" onClick={dismissAll}>Dismiss all</button>
                        </div>
                    )}
                </div>
            </aside>
        </NotificationContext.Provider>
    );
}

export const useNotifications = () => useContext(NotificationContext);
