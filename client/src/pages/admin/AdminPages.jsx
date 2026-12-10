import { useCallback, useState } from "react";
import { useNavigate } from "react-router-dom";
import { PortalHeader, StatusBadge } from "../../components/PortalLayout";
import useApiData from "../../hooks/useApiData";
import { api, emitDataChanged } from "../../api/client";
import { useToast } from "../../context/ToastContext";
import { useConfirm } from "../../context/ConfirmContext";
import { formatDate } from "../../lib/format";
import { Empty } from "../mechanic/shared";
import GarageReview from "./GarageReview";

function waiting(date) {
    const hours = Math.round((Date.now() - new Date(date).getTime()) / 3600000);
    if (hours < 1) return "just now";
    if (hours < 24) return `${hours} h ago`;
    return `${Math.round(hours / 24)} day(s) ago`;
}

export function AdminOverview() {
    const navigate = useNavigate();
    const { data } = useApiData("/admin/stats");
    const [reviewing, setReviewing] = useState(null);
    const closeReview = useCallback(() => setReviewing(null), []);
    const s = data ? data.stats : null;

    const cards = s ? [
        ["fa-file-signature", "warning", s.pending, "Pending applications", "/admin/applications"],
        ["fa-store", "success", s.approved, `Live garages${s.suspended ? ` · ${s.suspended} suspended` : ""}`, "/admin/garages"],
        ["fa-users", "info", s.customers, `Customers · ${s.mechanics} mechanics`, "/admin/users"],
        ["fa-receipt", "", s.bookings, `Bookings · ${s.completed} completed`, null],
        ["fa-truck-medical", "danger", s.activeSos, "Active SOS right now", null]
    ] : [];

    return (
        <>
            <PortalHeader eyebrow="Admin panel" title="Overview" subtitle="Garage approvals, users and platform activity at a glance." />
            <section className="pt-grid cols-4 admin-stats">
                {cards.map(([icon, tone, value, label, to]) => {
                    const Tag = to ? "button" : "div";
                    return (
                        <Tag key={label} type={to ? "button" : undefined} className="pt-card pt-stat" onClick={to ? () => navigate(to) : undefined}>
                            <div className={`pt-stat-icon ${tone}`}><i className={`fas ${icon}`} /></div>
                            <div><strong>{value}</strong><span>{label}</span></div>
                        </Tag>
                    );
                })}
            </section>
            <div className="pt-card">
                <div className="pt-card-head">
                    <div><span className="pt-label">Oldest first</span><h2>Waiting for review</h2></div>
                    <button type="button" className="pt-btn sm ghost" onClick={() => navigate("/admin/applications")}>Open queue</button>
                </div>
                {data && data.pending.length ? (
                    <div className="pt-list">
                        {data.pending.map(g => (
                            <div className="pt-list-item" key={g.id}>
                                <div className="pt-list-icon"><i className="fas fa-store" /></div>
                                <div className="pt-list-body"><strong>{g.garageName}</strong><span>{g.city || g.address} · submitted {waiting(g.submittedAt)}</span></div>
                                <button type="button" className="pt-btn sm primary" onClick={() => setReviewing(g.id)}>Review</button>
                            </div>
                        ))}
                    </div>
                ) : <Empty icon="fa-circle-check" title="All caught up">No applications waiting.</Empty>}
            </div>
            {reviewing && <GarageReview garageId={reviewing} onClose={closeReview} />}
        </>
    );
}

export function AdminGarages({ queue = false }) {
    const [status, setStatus] = useState(queue ? "pending" : "all");
    const [q, setQ] = useState("");
    const query = { status: status === "all" ? undefined : status, q: q.trim() || undefined };
    const { data, loading } = useApiData("/admin/garages", { query });
    const [reviewing, setReviewing] = useState(null);
    const closeReview = useCallback(() => setReviewing(null), []);
    const garages = (data && data.garages) || [];

    return (
        <>
            <PortalHeader eyebrow="Admin panel" title={queue ? "Applications" : "Garages"}
                subtitle={queue ? "New garage registrations. Check the documents, then approve or reject with a reason." : "Every garage on the platform."}>
                <input className="pt-input" type="search" placeholder="Search name, city, phone" value={q} onChange={e => setQ(e.target.value)} aria-label="Search garages" />
            </PortalHeader>
            {!queue && (
                <div className="pt-tabs" role="tablist">
                    {["all", "pending", "approved", "rejected", "suspended"].map(key => (
                        <button key={key} type="button" role="tab" aria-selected={status === key} className={status === key ? "active" : ""} onClick={() => setStatus(key)}>
                            {key[0].toUpperCase() + key.slice(1)}
                        </button>
                    ))}
                </div>
            )}
            {loading && !data ? <Empty icon="fa-spinner fa-spin" title="Loading…" /> : garages.length ? (
                <div className="pt-card pt-table-wrap">
                    <table className="pt-table">
                        <thead><tr><th>Garage</th><th>Owner</th><th>City</th><th>Docs</th><th>{queue ? "Waiting" : "Rating"}</th><th>Status</th><th /></tr></thead>
                        <tbody>
                            {garages.map(g => (
                                <tr key={g.id}>
                                    <td><strong>{g.garageName}</strong><small>{g.phone}</small></td>
                                    <td>{g.ownerName}<small>{g.user ? g.user.email : ""}</small></td>
                                    <td>{g.city || "—"}</td>
                                    <td>{g.documents.length}</td>
                                    <td>{queue ? waiting(g.submittedAt) : g.ratingCount ? `${g.ratingAvg.toFixed(1)} ★ (${g.ratingCount})` : "—"}</td>
                                    <td><StatusBadge status={g.approvalStatus} /></td>
                                    <td><button type="button" className="pt-btn sm primary" onClick={() => setReviewing(g.id)}>{g.approvalStatus === "pending" ? "Review" : "Open"}</button></td>
                                </tr>
                            ))}
                        </tbody>
                    </table>
                </div>
            ) : <Empty icon={queue ? "fa-circle-check" : "fa-store"} title={queue ? "No pending applications" : "No garages found"}>{queue ? "New registrations will appear here." : "Try a different filter."}</Empty>}
            {reviewing && <GarageReview garageId={reviewing} onClose={closeReview} />}
        </>
    );
}

export function AdminUsers() {
    const toast = useToast();
    const confirm = useConfirm();
    const [role, setRole] = useState("customer");
    const [q, setQ] = useState("");
    const { data, loading } = useApiData("/admin/users", { query: { role, q: q.trim() || undefined } });
    const users = (data && data.users) || [];

    const toggleBlock = async u => {
        try {
            if (u.status === "blocked") {
                if (!(await confirm({ title: `Unblock ${u.name}?`, confirmText: "Unblock" }))) return;
                const res = await api(`/admin/users/${u.id}/unblock`, { method: "POST" });
                toast(res.message);
            } else {
                const reason = await confirm({ title: `Block ${u.name}?`, message: "They're signed out everywhere and can't log in until you unblock them.", input: { label: "Reason (shown to the user)", required: true }, confirmText: "Block", danger: true });
                if (!reason) return;
                const res = await api(`/admin/users/${u.id}/block`, { method: "POST", body: { reason } });
                toast(res.message);
            }
            emitDataChanged();
        } catch (err) {
            toast(err.message, true);
        }
    };

    return (
        <>
            <PortalHeader eyebrow="Admin panel" title="Users" subtitle="Customer and mechanic accounts.">
                <input className="pt-input" type="search" placeholder="Search name, email, phone" value={q} onChange={e => setQ(e.target.value)} aria-label="Search users" />
            </PortalHeader>
            <div className="pt-tabs" role="tablist">
                {[["customer", "Customers"], ["mechanic", "Mechanics"]].map(([key, label]) => (
                    <button key={key} type="button" role="tab" aria-selected={role === key} className={role === key ? "active" : ""} onClick={() => setRole(key)}>{label}</button>
                ))}
            </div>
            {loading && !data ? <Empty icon="fa-spinner fa-spin" title="Loading…" /> : users.length ? (
                <div className="pt-card pt-table-wrap">
                    <table className="pt-table">
                        <thead><tr><th>Name</th><th>Email</th><th>Phone</th><th>Sign-in</th><th>{role === "customer" ? "Bookings" : "City"}</th><th>Joined</th><th>Status</th><th /></tr></thead>
                        <tbody>
                            {users.map(u => (
                                <tr key={u.id}>
                                    <td><strong>{u.name}</strong></td>
                                    <td>{u.email}</td>
                                    <td>{u.phone || "—"}</td>
                                    <td>{[u.hasPassword && "Password", u.hasGoogle && "Google"].filter(Boolean).join(" + ") || "—"}</td>
                                    <td>{role === "customer" ? u.bookings : u.location || "—"}</td>
                                    <td>{formatDate(u.createdAt)}</td>
                                    <td><StatusBadge status={u.status} />{u.status === "blocked" && u.blockedReason && <small>{u.blockedReason}</small>}</td>
                                    <td><button type="button" className={`pt-btn sm ${u.status === "blocked" ? "success" : "danger"}`} onClick={() => toggleBlock(u)}>{u.status === "blocked" ? "Unblock" : "Block"}</button></td>
                                </tr>
                            ))}
                        </tbody>
                    </table>
                </div>
            ) : <Empty icon="fa-users" title="No users found" />}
        </>
    );
}
