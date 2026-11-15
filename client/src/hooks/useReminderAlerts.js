import { useEffect } from "react";
import { api } from "../api/client";

/**
 * Real browser notifications for reminders.
 *
 * The old Reminders page had a "Browser notification" switch on every
 * reminder, but nothing ever showed a notification. This checks once a
 * minute (while the app is open) for reminders whose due date + time has
 * passed, shows a notification once, and records that on the server so it
 * isn't shown again on another refresh or device.
 */
export function canNotify() {
    return typeof window !== "undefined" && "Notification" in window;
}

export async function requestNotificationPermission() {
    if (!canNotify()) return "unsupported";
    if (Notification.permission !== "default") return Notification.permission;
    try {
        return await Notification.requestPermission();
    } catch {
        return Notification.permission;
    }
}

function dueTimestamp(reminder) {
    const time = reminder.time || "09:00";
    const due = new Date(`${reminder.date}T${time}:00`);
    return Number.isNaN(due.getTime()) ? null : due.getTime();
}

export default function useReminderAlerts(enabled) {
    useEffect(() => {
        if (!enabled || !canNotify()) return undefined;
        let stopped = false;

        async function check() {
            if (stopped || Notification.permission !== "granted") return;
            let reminders;
            try {
                ({ reminders } = await api("/reminders"));
            } catch {
                return;
            }
            const now = Date.now();
            for (const reminder of reminders) {
                if (!reminder.notify || reminder.completed || reminder.notifiedAt) continue;
                const due = dueTimestamp(reminder);
                if (due === null || due > now) continue;
                // Claim it on the server first; only the first tab/device to claim shows it.
                let claim;
                try {
                    claim = await api(`/reminders/${reminder.id}/notified`, { method: "PATCH" });
                } catch {
                    continue;
                }
                if (!claim || !claim.claimed) continue;
                try {
                    new Notification(`AutoNexus reminder: ${reminder.title}`, {
                        body: `${reminder.category}${reminder.vehicleName ? ` • ${reminder.vehicleName}` : ""}${reminder.notes ? `\n${reminder.notes}` : ""}`,
                        tag: `autonexus-reminder-${reminder.id}`
                    });
                } catch {
                    /* some browsers only allow notifications from a service worker */
                }
            }
        }

        check();
        const timer = setInterval(check, 60000);
        return () => {
            stopped = true;
            clearInterval(timer);
        };
    }, [enabled]);
}
