import { useEffect, useMemo, useState } from "react";
import { useLocation, useNavigate } from "react-router-dom";
import usePageStyles from "../hooks/usePageStyles";
import remindersCss from "../styles/pages/reminders.css?inline";
import useApiData from "../hooks/useApiData";
import Modal from "../components/Modal";
import { NotificationBell, ProfileShortcut, TopSearch } from "../components/TopbarActions";
import { api, emitDataChanged } from "../api/client";
import { useToast } from "../context/ToastContext";
import { useConfirm } from "../context/ConfirmContext";
import { useAuth } from "../context/AuthContext";
import { canNotify, requestNotificationPermission } from "../hooks/useReminderAlerts";
import { daysUntil, formatDate, formatTime, getActiveVehicle, todayISO } from "../lib/format";

const CATEGORIES = ["Service", "Insurance", "PUC", "RC", "Tyres", "Battery", "Other"];
const ICONS = { Service: "fa-screwdriver-wrench", Insurance: "fa-shield-halved", PUC: "fa-leaf", RC: "fa-id-card", Tyres: "fa-circle-dot", Battery: "fa-car-battery", Other: "fa-bell" };

function getState(reminder) {
    if (reminder.completed) return { key: "completed", label: "Completed", dueClass: "due-complete" };
    const days = daysUntil(reminder.date);
    if (days < 0) return { key: "overdue", label: "Overdue", dueClass: "due-overdue" };
    if (days <= 7) return { key: "soon", label: "Due Soon", dueClass: "due-soon" };
    return { key: "pending", label: "Upcoming", dueClass: "due-normal" };
}

function dueText(reminder) {
    if (reminder.completed) return "Completed";
    const days = daysUntil(reminder.date);
    if (days < 0) return `${Math.abs(days)} day(s) overdue`;
    if (days === 0) return "Today";
    if (days === 1) return "Tomorrow";
    return `In ${days} days`;
}

function ReminderForm({ initial, vehicles, onClose, onSaved }) {
    const toast = useToast();
    const { user } = useAuth();
    const active = getActiveVehicle(vehicles);
    const [form, setForm] = useState(() => ({
        title: initial.title || "",
        vehicle: initial.vehicle || (active ? active.id : ""),
        category: initial.category || "Service",
        date: initial.date || todayISO(),
        time: initial.time || "09:00",
        notes: initial.notes || "",
        notify: initial.notify !== false
    }));
    const [error, setError] = useState("");
    const [busy, setBusy] = useState(false);
    const set = key => event => setForm(prev => ({ ...prev, [key]: event.target.type === "checkbox" ? event.target.checked : event.target.value }));

    // If the vehicle list arrives after the form opened, pick the active vehicle.
    useEffect(() => {
        if (!form.vehicle && active) setForm(prev => ({ ...prev, vehicle: active.id }));
    }, [active, form.vehicle]);

    const submit = async event => {
        event.preventDefault();
        if (!form.title.trim()) return setError("Please enter a reminder title.");
        if (!form.vehicle) return setError("Add a vehicle on the My Vehicles page first.");
        setBusy(true);
        setError("");
        try {
            const body = { ...form, title: form.title.trim(), notes: form.notes.trim() };
            if (initial.id) await api(`/reminders/${initial.id}`, { method: "PUT", body });
            else await api("/reminders", { method: "POST", body });

            if (form.notify && canNotify()) {
                const permission = await requestNotificationPermission();
                if (permission === "denied") toast("Reminder saved. Browser notifications are blocked for this site, so allow them in your browser settings to get alerts.", true, 5000);
                else if (user && user.settings && user.settings.notifications === false) toast("Reminder saved. Notifications are turned off in your Profile settings.");
                else toast(initial.id ? "Reminder updated." : "Reminder saved.");
            } else {
                toast(initial.id ? "Reminder updated." : "Reminder saved.");
            }
            onSaved();
        } catch (err) {
            setError(err.message);
        } finally {
            setBusy(false);
        }
    };

    return (
        <Modal open onClose={onClose} id="reminderModal">
            <span className="section-label">VEHICLE CARE</span>
            <h2 id="modalTitle">{initial.id ? "Edit Reminder" : "Add Reminder"}</h2>
            <p className="modal-subtitle">Create a reminder so AutoNexus can keep your vehicle maintenance organised.</p>
            <form id="reminderForm" onSubmit={submit}>
                {error && <div className="an-form-message an-error" role="alert">{error}</div>}
                <label>Reminder Title
                    <div className="input-wrap">
                        <i className="fas fa-bell" />
                        <input id="reminderTitle" type="text" placeholder="e.g. Hyundai Creta Service" required maxLength={120} value={form.title} onChange={set("title")} />
                    </div>
                </label>
                <div className="form-row">
                    <label>Vehicle
                        <select id="reminderVehicle" required value={form.vehicle} onChange={set("vehicle")} disabled={!vehicles.length}>
                            {vehicles.length
                                ? vehicles.map(v => <option key={v.id} value={v.id}>{v.name || v.number}</option>)
                                : <option value="">Add a vehicle first</option>}
                        </select>
                    </label>
                    <label>Category
                        <select id="reminderCategory" required value={form.category} onChange={set("category")}>
                            {CATEGORIES.map(c => <option key={c}>{c}</option>)}
                        </select>
                    </label>
                </div>
                <div className="form-row">
                    <label>Due Date<input id="reminderDate" type="date" required value={form.date} onChange={set("date")} /></label>
                    <label>Reminder Time<input id="reminderTime" type="time" required value={form.time} onChange={set("time")} /></label>
                </div>
                <label>Notes
                    <textarea id="reminderNotes" placeholder="Add notes about this reminder..." maxLength={1000} value={form.notes} onChange={set("notes")} />
                </label>
                <label className="switch-row">
                    <span>
                        <strong>Browser notification</strong>
                        <small>{canNotify() ? "Show a notification when this reminder is due (while AutoNexus is open)." : "This browser doesn't support notifications."}</small>
                    </span>
                    <input id="notificationToggle" type="checkbox" checked={form.notify} onChange={set("notify")} disabled={!canNotify()} />
                </label>
                <button className="save-btn" type="submit" disabled={busy}>
                    <i className="fas fa-check" /> {busy ? "Saving..." : "Save Reminder"}
                </button>
            </form>
        </Modal>
    );
}

function ReminderDetails({ reminder, onClose }) {
    const state = getState(reminder);
    return (
        <Modal open onClose={onClose} id="viewModal" contentClassName="modal-content small">
            <span className="section-label">REMINDER DETAILS</span>
            <div id="viewContent">
                <h2 className="detail-title">{reminder.title}</h2>
                <p className="detail-vehicle"><i className="fas fa-car" /> {reminder.vehicleName || "—"}</p>
                <div className="detail-grid">
                    <div className="detail-box"><span>Status</span><strong>{state.label}</strong></div>
                    <div className="detail-box"><span>Category</span><strong>{reminder.category}</strong></div>
                    <div className="detail-box"><span>Due Date</span><strong>{formatDate(reminder.date)}</strong></div>
                    <div className="detail-box"><span>Time</span><strong>{formatTime(reminder.time)}</strong></div>
                </div>
                <div className="detail-notes"><strong>Notes</strong><br />{reminder.notes || "No notes added."}</div>
            </div>
        </Modal>
    );
}

function DayDetails({ date, reminders, onClose, onAdd }) {
    return (
        <Modal open onClose={onClose} id="viewModal" contentClassName="modal-content small">
            <span className="section-label">REMINDER DETAILS</span>
            <div id="viewContent">
                <h2 className="detail-title">{formatDate(date)}</h2>
                <div className="calendar-reminder-list">
                    {reminders.map(r => {
                        const state = getState(r);
                        return (
                            <article className="calendar-reminder-item" key={r.id}>
                                <strong>{r.title || "Reminder"}</strong>
                                <span>{r.vehicleName || "—"} • {r.category || "—"}</span>
                                <span>{formatDate(r.date)} • {formatTime(r.time)}</span>
                                <span className={`status ${state.key}`}>{state.label}</span>
                                <p>{r.notes || "No notes."}</p>
                            </article>
                        );
                    })}
                </div>
                <div className="an-inline-actions">
                    <button className="primary-btn" type="button" onClick={onAdd}><i className="fas fa-plus" /> Add reminder on this date</button>
                </div>
            </div>
        </Modal>
    );
}

function Calendar({ reminders, onDayClick }) {
    const [cursor, setCursor] = useState(() => {
        const now = new Date();
        return new Date(now.getFullYear(), now.getMonth(), 1);
    });
    const year = cursor.getFullYear();
    const month = cursor.getMonth();
    const firstDay = new Date(year, month, 1).getDay();
    const daysInMonth = new Date(year, month + 1, 0).getDate();
    const previousDays = new Date(year, month, 0).getDate();
    const today = todayISO();

    const cells = [];
    for (let i = firstDay - 1; i >= 0; i--) cells.push({ day: previousDays - i, current: false });
    for (let day = 1; day <= daysInMonth; day++) {
        cells.push({ day, current: true, date: `${year}-${String(month + 1).padStart(2, "0")}-${String(day).padStart(2, "0")}` });
    }
    let next = 1;
    while (cells.length < 42) cells.push({ day: next++, current: false });

    const pendingDates = new Set(reminders.filter(r => !r.completed).map(r => r.date));

    return (
        <div className="panel calendar-panel">
            <div className="panel-header">
                <div>
                    <span className="section-label">SCHEDULE</span>
                    <h2>Upcoming Calendar</h2>
                </div>
                <i className="fas fa-calendar-days" />
            </div>
            <div className="calendar-header">
                <button id="prevMonth" type="button" aria-label="Previous month" onClick={() => setCursor(new Date(year, month - 1, 1))}><i className="fas fa-chevron-left" /></button>
                <strong id="calendarTitle">{cursor.toLocaleDateString("en-IN", { month: "long", year: "numeric" })}</strong>
                <button id="nextMonth" type="button" aria-label="Next month" onClick={() => setCursor(new Date(year, month + 1, 1))}><i className="fas fa-chevron-right" /></button>
            </div>
            <div className="weekdays">
                {["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"].map(d => <span key={d}>{d}</span>)}
            </div>
            <div id="calendarGrid" className="calendar-grid">
                {cells.map((cell, index) => cell.current ? (
                    <div key={cell.date} role="button" tabIndex={0}
                        className={`calendar-day current-month ${cell.date === today ? "today" : ""} ${pendingDates.has(cell.date) ? "has-reminder" : ""}`}
                        onClick={() => onDayClick(cell.date)} onKeyDown={e => e.key === "Enter" && onDayClick(cell.date)}>
                        {cell.day}
                    </div>
                ) : <div key={`x${index}`} className="calendar-day">{cell.day}</div>)}
            </div>
        </div>
    );
}

export default function Reminders() {
    usePageStyles(remindersCss);
    const toast = useToast();
    const confirm = useConfirm();
    const navigate = useNavigate();
    const location = useLocation();
    const { data, loading } = useApiData("/reminders", { initial: { reminders: [] } });
    const { data: vehicleData } = useApiData("/vehicles", { initial: { vehicles: [] } });
    const reminders = (data && data.reminders) || [];
    const vehicles = (vehicleData && vehicleData.vehicles) || [];

    const [query, setQuery] = useState("");
    const [statusFilter, setStatusFilter] = useState("all");
    const [categoryFilter, setCategoryFilter] = useState("all");
    const [editing, setEditing] = useState(null);
    const [viewing, setViewing] = useState(null);
    const [dayView, setDayView] = useState(null);

    // Dashboard "Add Reminder" quick action opens the form straight away.
    useEffect(() => {
        if (location.state && location.state.openAdd) {
            setEditing({});
            navigate(location.pathname, { replace: true, state: null });
        }
    }, [location.state, location.pathname, navigate]);

    const filtered = useMemo(() => {
        const q = query.trim().toLowerCase();
        return reminders
            .filter(r => {
                const state = getState(r);
                const text = [r.title, r.vehicleName, r.category, r.notes].join(" ").toLowerCase();
                return text.includes(q) && (statusFilter === "all" || state.key === statusFilter) && (categoryFilter === "all" || r.category === categoryFilter);
            })
            .sort((a, b) => {
                if (a.completed !== b.completed) return a.completed ? 1 : -1;
                return `${a.date}T${a.time || ""}`.localeCompare(`${b.date}T${b.time || ""}`);
            });
    }, [reminders, query, statusFilter, categoryFilter]);

    const pending = reminders.filter(r => !r.completed);
    const dueSoon = pending.filter(r => { const d = daysUntil(r.date); return d >= 0 && d <= 7; }).length;
    const completed = reminders.length - pending.length;
    const monthPrefix = todayISO().slice(0, 7);
    const monthCount = reminders.filter(r => String(r.date).startsWith(monthPrefix)).length;

    const setCompleted = async (reminder, value) => {
        try {
            await api(`/reminders/${reminder.id}/complete`, { method: "PATCH", body: { completed: value } });
            emitDataChanged();
        } catch (err) {
            toast(err.message, true);
        }
    };

    const remove = async reminder => {
        if (!(await confirm({ title: `Delete "${reminder.title}"?`, confirmText: "Delete", danger: true }))) return;
        try {
            await api(`/reminders/${reminder.id}`, { method: "DELETE" });
            emitDataChanged();
        } catch (err) {
            toast(err.message, true);
        }
    };

    const onDayClick = date => {
        const dayReminders = reminders.filter(r => r.date === date);
        // An empty day used to silently change a hidden form field. It now opens the form for that date.
        if (!dayReminders.length) setEditing({ date });
        else setDayView(date);
    };

    return (
        <>
            <main className="dashboard">
                <header className="topbar">
                    <div className="welcome">
                        <span className="eyebrow">VEHICLE CARE</span>
                        <h1>Reminders</h1>
                        <p>Never miss a service, renewal or important vehicle maintenance task.</p>
                    </div>
                    <div className="top-right">
                        <TopSearch value={query} onChange={setQuery} />
                        <NotificationBell />
                        <ProfileShortcut />
                    </div>
                </header>

                <section className="overview">
                    <div className="overview-card">
                        <div className="overview-icon"><i className="fas fa-calendar-days" /></div>
                        <div><strong id="totalCount">{reminders.length}</strong><span>Total Reminders</span></div>
                    </div>
                    <div className="overview-card urgent-card">
                        <div className="overview-icon"><i className="fas fa-circle-exclamation" /></div>
                        <div><strong id="dueSoonCount">{dueSoon}</strong><span>Due Soon</span></div>
                    </div>
                    <div className="overview-card">
                        <div className="overview-icon"><i className="fas fa-circle-check" /></div>
                        <div><strong id="completedCount">{completed}</strong><span>Completed</span></div>
                    </div>
                    <div className="overview-card">
                        <div className="overview-icon"><i className="fas fa-calendar-check" /></div>
                        <div><strong id="monthCount">{monthCount}</strong><span>This Month</span></div>
                    </div>
                </section>

                <section className="page-heading">
                    <div>
                        <span className="section-label">MAINTENANCE PLANNER</span>
                        <h2>My Reminders</h2>
                    </div>
                    <button className="primary-btn" id="addReminderBtn" type="button" onClick={() => setEditing({})}>
                        <i className="fas fa-plus" /> Add Reminder
                    </button>
                </section>

                <div className="toolbar">
                    <div className="reminder-search">
                        <i className="fas fa-search" />
                        <input id="reminderSearch" type="text" placeholder="Search reminder, vehicle or category..." value={query} onChange={e => setQuery(e.target.value)} />
                    </div>
                    <select id="statusFilter" value={statusFilter} onChange={e => setStatusFilter(e.target.value)} aria-label="Filter by status">
                        <option value="all">All Status</option>
                        <option value="pending">Upcoming</option>
                        <option value="soon">Due Soon</option>
                        <option value="completed">Completed</option>
                        <option value="overdue">Overdue</option>
                    </select>
                    <select id="categoryFilter" value={categoryFilter} onChange={e => setCategoryFilter(e.target.value)} aria-label="Filter by category">
                        <option value="all">All Categories</option>
                        <option value="Service">Service</option>
                        <option value="Insurance">Insurance</option>
                        <option value="PUC">PUC</option>
                        <option value="RC">RC / Registration</option>
                        <option value="Tyres">Tyres</option>
                        <option value="Battery">Battery</option>
                        <option value="Other">Other</option>
                    </select>
                </div>

                <section id="reminderContainer" className="reminder-grid">
                    {!filtered.length ? (
                        <div className="empty-state">
                            <i className="fas fa-calendar-xmark" />
                            <h3>{loading ? "Loading reminders..." : "No reminders found"}</h3>
                            <p>Try another filter or add a new reminder.</p>
                        </div>
                    ) : filtered.map(r => {
                        const state = getState(r);
                        return (
                            <article className={`reminder-card ${state.key}`} key={r.id}>
                                <div className="reminder-top">
                                    <div className={`reminder-icon ${String(r.category).toLowerCase()}`}><i className={`fas ${ICONS[r.category] || "fa-bell"}`} /></div>
                                    <span className={`status ${state.key}`}>{state.label}</span>
                                </div>
                                <h3>{r.title}</h3>
                                <p className="vehicle-line"><i className="fas fa-car" /> {r.vehicleName || "—"}</p>
                                <div className="reminder-info">
                                    <div className="info-box"><span>Due Date</span><strong>{formatDate(r.date)}</strong></div>
                                    <div className="info-box"><span>Countdown</span><strong className={state.dueClass}>{dueText(r)}</strong></div>
                                    <div className="info-box"><span>Category</span><strong>{r.category}</strong></div>
                                    <div className="info-box"><span>Time</span><strong>{formatTime(r.time)}</strong></div>
                                </div>
                                <div className="reminder-actions">
                                    <button type="button" onClick={() => setViewing(r)}><i className="fas fa-eye" /> View</button>
                                    {r.completed ? (
                                        <button type="button" className="complete" onClick={() => setCompleted(r, false)}><i className="fas fa-rotate-left" /> Undo</button>
                                    ) : (
                                        <button type="button" className="complete" onClick={() => setCompleted(r, true)}><i className="fas fa-check" /> Done</button>
                                    )}
                                    <button type="button" aria-label={`Edit ${r.title}`} onClick={() => setEditing(r)}><i className="fas fa-pen" /></button>
                                    <button type="button" className="delete" aria-label={`Delete ${r.title}`} onClick={() => remove(r)}><i className="fas fa-trash" /></button>
                                </div>
                            </article>
                        );
                    })}
                </section>

                <section className="bottom-grid">
                    <Calendar reminders={reminders} onDayClick={onDayClick} />

                    <div className="panel">
                        <div className="panel-header">
                            <div>
                                <span className="section-label">QUICK ACTIONS</span>
                                <h2>Vehicle Care</h2>
                            </div>
                            <i className="fas fa-car-side" />
                        </div>
                        {[
                            ["serviceAction", "service", "fa-screwdriver-wrench", "Schedule Service", "Find a mechanic for your vehicle.", "/mechanics"],
                            ["documentAction", "document", "fa-folder-open", "Check Documents", "Review insurance, RC and PUC.", "/documents"],
                            ["vehicleAction", "vehicle", "fa-car", "My Vehicles", "Manage your vehicle information.", "/vehicles"]
                        ].map(([id, cls, icon, title, text, to]) => (
                            <div className="quick-action" id={id} key={id} role="link" tabIndex={0}
                                onClick={() => navigate(to)} onKeyDown={e => e.key === "Enter" && navigate(to)}>
                                <div className={`quick-icon ${cls}`}><i className={`fas ${icon}`} /></div>
                                <div><strong>{title}</strong><p>{text}</p></div>
                                <i className="fas fa-chevron-right" />
                            </div>
                        ))}
                    </div>
                </section>
            </main>

            {editing && (
                <ReminderForm initial={editing} vehicles={vehicles}
                    onClose={() => setEditing(null)}
                    onSaved={() => { setEditing(null); emitDataChanged(); }} />
            )}
            {viewing && <ReminderDetails reminder={viewing} onClose={() => setViewing(null)} />}
            {dayView && (
                <DayDetails date={dayView} reminders={reminders.filter(r => r.date === dayView)}
                    onClose={() => setDayView(null)}
                    onAdd={() => { const date = dayView; setDayView(null); setEditing({ date }); }} />
            )}
        </>
    );
}
