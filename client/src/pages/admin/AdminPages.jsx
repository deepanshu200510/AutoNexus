import { useCallback, useEffect, useState } from "react";
import Modal from "../../components/Modal";
import { PortalHeader, StatusBadge } from "../../components/PortalLayout";
import useApiData from "../../hooks/useApiData";
import { api, emitDataChanged } from "../../api/client";
import { useToast } from "../../context/ToastContext";
import { useConfirm } from "../../context/ConfirmContext";
import { formatDate } from "../../lib/format";
import { downloadCsv } from "../../lib/csv";
import { Empty } from "../mechanic/shared";
import GarageReview from "./GarageReview";

export { default as AdminOverview } from "./Overview";

function waiting(date) {
    const hours = Math.round((Date.now() - new Date(date).getTime()) / 3600000);
    if (hours < 1) return "just now";
    if (hours < 24) return `${hours} h ago`;
    return `${Math.round(hours / 24)} day(s) ago`;
}
const TYPE_LABEL = g => (g.offersWorkshop ? (g.offersDoorstep ? "Garage + doorstep" : "Garage") : "Individual (doorstep)");

export function AdminGarages({ queue = false }) {
    const [status, setStatus] = useState(queue ? "pending" : "all");
    const [type, setType] = useState("all");
    const [q, setQ] = useState("");
    useEffect(() => setStatus(queue ? "pending" : "all"), [queue]);
    const query = { status: status === "all" ? undefined : status, q: q.trim() || undefined };
    const { data, loading } = useApiData("/admin/garages", { query });
    const [reviewing, setReviewing] = useState(null);
    const closeReview = useCallback(() => setReviewing(null), []);
    const garages = ((data && data.garages) || []).filter(g => type === "all" || g.providerType === type || (type === "doorstep" && g.offersDoorstep));
    const exportCsv = () => downloadCsv(`autonexus-garages-${new Date().toISOString().slice(0, 10)}.csv`, [
        ["Name", g => g.garageName], ["Owner", g => g.ownerName], ["Email", g => (g.user ? g.user.email : "")], ["Phone", g => g.phone], ["City", g => g.city],
        ["Type", TYPE_LABEL], ["Travel km", g => (g.offersDoorstep ? g.serviceRadiusKm : "")], ["Status", g => g.approvalStatus], ["Rating", g => (g.ratingCount ? g.ratingAvg : "")],
        ["Reviews", g => g.ratingCount], ["Completed jobs", g => g.completedJobs], ["Submitted", g => formatDate(g.submittedAt)]
    ], garages);

    return (
        <>
            <PortalHeader eyebrow="Admin panel" title={queue ? "Applications" : "Garages & mechanics"}
                subtitle={queue ? "New registrations from garages and individual mechanics. Check the documents, then approve or reject with a reason." : "Every garage and mechanic on the platform."}>
                <input className="pt-input" type="search" placeholder="Search name, city, phone" value={q} onChange={e => setQ(e.target.value)} aria-label="Search garages" />
                {!queue && <button type="button" className="pt-btn sm" disabled={!garages.length} onClick={exportCsv}><i className="fas fa-file-csv" /> Export CSV</button>}
            </PortalHeader>
            <div className="pt-filters">
                {!queue && (
                    <div className="pt-tabs" role="tablist">
                        {["all", "pending", "approved", "rejected", "suspended"].map(key => (
                            <button key={key} type="button" role="tab" aria-selected={status === key} className={status === key ? "active" : ""} onClick={() => setStatus(key)}>
                                {key[0].toUpperCase() + key.slice(1)}
                            </button>
                        ))}
                    </div>
                )}
                <div className="pt-tabs" role="tablist" aria-label="Type">
                    {[["all", "All types"], ["garage", "Garages"], ["doorstep", "Doorstep"], ["mobile", "Individuals"]].map(([key, label]) => (
                        <button key={key} type="button" role="tab" aria-selected={type === key} className={type === key ? "active" : ""} onClick={() => setType(key)}>{label}</button>
                    ))}
                </div>
            </div>
            {loading && !data ? <Empty icon="fa-spinner fa-spin" title="Loading…" /> : garages.length ? (
                <div className="pt-card pt-table-wrap">
                    <table className="pt-table">
                        <thead><tr><th>Name</th><th>Owner</th><th>Type</th><th>City</th><th>Docs</th><th>{queue ? "Waiting" : "Rating"}</th><th>Status</th><th /></tr></thead>
                        <tbody>
                            {garages.map(g => (
                                <tr key={g.id}>
                                    <td><strong>{g.garageName}</strong><small>{g.phone}</small></td>
                                    <td>{g.ownerName}<small>{g.user ? g.user.email : ""}</small></td>
                                    <td>{g.offersWorkshop ? <i className="fas fa-store" title="Workshop" /> : null} {g.offersDoorstep ? <i className="fas fa-motorcycle" title="Doorstep" /> : null} <small>{TYPE_LABEL(g)}{g.offersDoorstep ? ` · ${g.serviceRadiusKm} km` : ""}</small></td>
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
            ) : <Empty icon={queue ? "fa-circle-check" : "fa-store"} title={queue ? "No pending applications" : "Nothing found"}>{queue ? "New registrations will appear here." : "Try a different filter."}</Empty>}
            {reviewing && <GarageReview garageId={reviewing} onClose={closeReview} />}
        </>
    );
}

function UserDetail({ userId, onClose, onOpenGarage }) {
    const toast = useToast();
    const [data, setData] = useState(null);
    useEffect(() => {
        let cancelled = false;
        api(`/admin/users/${userId}`).then(d => !cancelled && setData(d)).catch(err => { toast(err.message, true); onClose(); });
        return () => { cancelled = true; };
    }, [userId, toast, onClose]);
    if (!data) return <Modal open onClose={onClose} contentClassName="pt-modal"><div className="pt-empty"><i className="fas fa-spinner fa-spin" />Loading…</div></Modal>;
    const u = data.user;
    const completed = data.bookings.filter(b => b.status === "Completed");
    return (
        <Modal open onClose={onClose} contentClassName="pt-modal wide">
            <div className="pt-row between">
                <div><span className="pt-label">{u.role === "mechanic" ? "Mechanic account" : "Customer account"}</span><h2>{u.name}</h2></div>
                <StatusBadge status={u.status} />
            </div>
            <div className="pt-grid cols-4">
                {[["Bookings", data.bookings.length], ["Completed", completed.length], [u.role === "mechanic" ? "Earned" : "Spent", `₹${completed.reduce((s, b) => s + (b.amount || 0), 0).toLocaleString("en-IN")}`], [u.role === "mechanic" ? "Status" : "SOS raised", u.role === "mechanic" ? (data.garage ? data.garage.approvalStatus : "not registered") : data.sosCount]].map(([label, value]) => (
                    <div className="pt-card pt-stat compact" key={label}><div><strong>{value}</strong><span>{label}</span></div></div>
                ))}
            </div>
            <div className="pt-list mt-1">
                {[["fa-envelope", "Email", u.email], ["fa-phone", "Phone", u.phone || "—"], ["fa-location-dot", "City", u.location || "—"], ["fa-calendar", "Joined", formatDate(u.createdAt)],
                    ...(u.status === "blocked" ? [["fa-ban", "Blocked because", u.blockedReason || "—"]] : [])].map(([icon, label, value]) => (
                    <div className="pt-list-item" key={label}><div className="pt-list-icon"><i className={`fas ${icon}`} /></div><div className="pt-list-body"><span>{label}</span><strong>{value}</strong></div></div>
                ))}
            </div>
            {data.garage && <p className="mt-1"><button type="button" className="pt-btn sm" onClick={() => onOpenGarage(data.garage.id)}><i className="fas fa-store" /> Open {data.garage.garageName}</button></p>}
            {data.vehicles.length > 0 && <><h3 className="pt-group-title">Vehicles</h3><div className="pt-row">{data.vehicles.map(v => <span className="pt-chip" key={v.id}><i className="fas fa-car" /> {v.name} · {v.number}</span>)}</div></>}
            <h3 className="pt-group-title">Recent bookings</h3>
            {data.bookings.length ? (
                <div className="pt-list">
                    {data.bookings.slice(0, 8).map(b => (
                        <div className="pt-list-item" key={b.id}>
                            <div className="pt-list-body"><strong>{b.service} · {u.role === "mechanic" ? b.customerName : b.mechanic}</strong><span>{formatDate(b.confirmedDate || b.date)}{b.serviceMode === "doorstep" ? " · Doorstep" : ""}{b.status === "Completed" ? ` · ₹${(b.amount || 0).toLocaleString("en-IN")}` : ""}</span></div>
                            <StatusBadge status={b.status} />
                        </div>
                    ))}
                </div>
            ) : <p className="muted">No bookings yet.</p>}
            <div className="pt-modal-actions"><button type="button" className="pt-btn ghost" onClick={onClose}>Close</button></div>
        </Modal>
    );
}

export function AdminUsers() {
    const toast = useToast();
    const confirm = useConfirm();
    const [role, setRole] = useState("customer");
    const [blockedOnly, setBlockedOnly] = useState(false);
    const [q, setQ] = useState("");
    const { data, loading } = useApiData("/admin/users", { query: { role, q: q.trim() || undefined, status: blockedOnly ? "blocked" : undefined } });
    const [viewing, setViewing] = useState(null);
    const [garageOpen, setGarageOpen] = useState(null);
    const closeView = useCallback(() => setViewing(null), []);
    const closeGarage = useCallback(() => setGarageOpen(null), []);
    const users = (data && data.users) || [];

    const toggleBlock = async (event, u) => {
        event.stopPropagation();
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
    const exportCsv = () => downloadCsv(`autonexus-${role}s-${new Date().toISOString().slice(0, 10)}.csv`, [
        ["Name", u => u.name], ["Email", u => u.email], ["Phone", u => u.phone], ["City", u => u.location], ["Bookings", u => u.bookings],
        ...(role === "mechanic" ? [["Garage", u => (u.garage ? u.garage.name : "Not registered")], ["Garage status", u => (u.garage ? u.garage.status : "")]] : []),
        ["Joined", u => formatDate(u.createdAt)], ["Status", u => u.status]
    ], users);

    return (
        <>
            <PortalHeader eyebrow="Admin panel" title="Users" subtitle="Customer and mechanic accounts. Click a row for details.">
                <input className="pt-input" type="search" placeholder="Search name, email, phone" value={q} onChange={e => setQ(e.target.value)} aria-label="Search users" />
                <button type="button" className="pt-btn sm" disabled={!users.length} onClick={exportCsv}><i className="fas fa-file-csv" /> Export CSV</button>
            </PortalHeader>
            <div className="pt-filters">
                <div className="pt-tabs" role="tablist">
                    {[["customer", "Customers"], ["mechanic", "Mechanics"]].map(([key, label]) => (
                        <button key={key} type="button" role="tab" aria-selected={role === key} className={role === key ? "active" : ""} onClick={() => setRole(key)}>{label}</button>
                    ))}
                </div>
                <label className="pt-inline-field"><input type="checkbox" checked={blockedOnly} onChange={e => setBlockedOnly(e.target.checked)} /> Blocked only</label>
            </div>
            {loading && !data ? <Empty icon="fa-spinner fa-spin" title="Loading…" /> : users.length ? (
                <div className="pt-card pt-table-wrap">
                    <table className="pt-table">
                        <thead><tr><th>Name</th><th>Email</th><th>Phone</th><th>{role === "customer" ? "Bookings" : "Garage / type"}</th><th>Joined</th><th>Status</th><th /></tr></thead>
                        <tbody>
                            {users.map(u => (
                                <tr key={u.id} className="pt-row-link" onClick={() => setViewing(u.id)} tabIndex={0} onKeyDown={e => e.key === "Enter" && setViewing(u.id)}>
                                    <td><strong>{u.name}</strong><small>{u.location || ""}</small></td>
                                    <td>{u.email}</td>
                                    <td>{u.phone || "—"}</td>
                                    <td>{role === "customer" ? u.bookings : u.garage ? <>{u.garage.name}<small>{u.garage.type === "mobile" ? "Individual" : u.garage.type === "both" ? "Garage + doorstep" : "Garage"} · <StatusBadge status={u.garage.status} /></small></> : <small className="muted">Not registered yet</small>}</td>
                                    <td>{formatDate(u.createdAt)}</td>
                                    <td><StatusBadge status={u.status} />{u.status === "blocked" && u.blockedReason && <small>{u.blockedReason}</small>}</td>
                                    <td><button type="button" className={`pt-btn sm ${u.status === "blocked" ? "success" : "danger"}`} onClick={e => toggleBlock(e, u)}>{u.status === "blocked" ? "Unblock" : "Block"}</button></td>
                                </tr>
                            ))}
                        </tbody>
                    </table>
                </div>
            ) : <Empty icon="fa-users" title="No users found" />}
            {viewing && <UserDetail userId={viewing} onClose={closeView} onOpenGarage={id => { setViewing(null); setGarageOpen(id); }} />}
            {garageOpen && <GarageReview garageId={garageOpen} onClose={closeGarage} />}
        </>
    );
}
