import { useEffect, useRef, useState } from "react";
import Modal from "../../components/Modal";
import { StatusBadge } from "../../components/PortalLayout";
import { AuthImage, AuthPreview } from "../../components/AuthFile";
import { api, emitDataChanged } from "../../api/client";
import { useToast } from "../../context/ToastContext";
import { useConfirm } from "../../context/ConfirmContext";
import { formatDate, formatSize } from "../../lib/format";
import { createMap, destroyMap, divIcon, L } from "../../lib/map";
import { CATEGORY_LABELS, priceRange } from "../mechanic/shared";
import { BreakdownBars } from "../../components/BarChart";
import { STATUS_LABELS } from "../../components/PortalLayout";

export const TONES = { Completed: "success", Accepted: "info", OnTheWay: "info", InProgress: "", Requested: "warning", TimeProposed: "warning", Rejected: "danger", Cancelled: "danger", Expired: "muted" };

function MiniMap({ lat, lng, radiusKm = 0 }) {
    const el = useRef(null);
    useEffect(() => {
        const map = createMap(el.current, { center: [lat, lng], zoom: 15, zoomControl: true });
        L.marker([lat, lng], { icon: divIcon('<div class="pt-map-pin"><i class="fas fa-store"></i></div>', [34, 34], [17, 34]) }).addTo(map);
        if (radiusKm) {
            const circle = L.circle([lat, lng], { radius: radiusKm * 1000, color: "#c8a96a", weight: 1.5, fillOpacity: 0.06, dashArray: "6 6" }).addTo(map);
            map.fitBounds(circle.getBounds(), { padding: [10, 10], animate: false });
        }
        return () => destroyMap(map);
    }, [lat, lng, radiusKm]);
    return <div ref={el} className="pt-map" style={{ height: 220 }} />;
}

/**
 * Full application review: details, map, photos, documents, and the
 * approve / reject / suspend / reactivate actions.
 */
export default function GarageReview({ garageId, onClose }) {
    const toast = useToast();
    const confirm = useConfirm();
    const [data, setData] = useState(null);
    const [preview, setPreview] = useState(null);
    const [busy, setBusy] = useState(false);
    const [tab, setTab] = useState("details");

    useEffect(() => {
        let cancelled = false;
        api(`/admin/garages/${garageId}`)
            .then(d => !cancelled && setData(d))
            .catch(err => { toast(err.message, true); onClose(); });
        return () => { cancelled = true; };
    }, [garageId, toast, onClose]);

    const act = async (action, body) => {
        setBusy(true);
        try {
            const res = await api(`/admin/garages/${garageId}/${action}`, { method: "POST", body });
            toast(res.message);
            emitDataChanged();
            setData(d => ({ ...d, garage: { ...d.garage, ...res.garage, user: d.garage.user } }));
        } catch (err) {
            toast(err.message, true);
        } finally {
            setBusy(false);
        }
    };

    const approve = async () => {
        if (await confirm({ title: `Approve ${data.garage.garageName}?`, message: "The garage goes live on the customer map and the owner gets their dashboard straight away.", confirmText: "Approve" })) act("approve");
    };
    const reject = async () => {
        const reason = await confirm({ title: "Reject application", message: "The owner sees this reason and can fix and resubmit.", input: { label: "What needs fixing?", placeholder: "e.g. The shop licence photo is blurry - please upload a clearer copy", required: true, minLength: 10 }, confirmText: "Reject", danger: true });
        if (reason) act("reject", { reason });
    };
    const suspend = async () => {
        const reason = await confirm({ title: "Suspend this garage?", message: "It disappears from the map and its pending/upcoming bookings are cancelled.", input: { label: "Reason", required: true }, confirmText: "Suspend", danger: true });
        if (reason) act("suspend", { reason });
    };
    const reactivate = async () => {
        if (await confirm({ title: "Reactivate this garage?", confirmText: "Reactivate" })) act("reactivate");
    };

    if (!data) {
        return <Modal open onClose={onClose} contentClassName="pt-modal wide"><div className="pt-empty"><i className="fas fa-spinner fa-spin" />Loading application…</div></Modal>;
    }

    const g = data.garage;
    const fileUrl = f => `/admin/garages/${g.id}/files/${f.id}`;
    const typeLabel = g.offersWorkshop ? (g.offersDoorstep ? "Garage + doorstep service" : "Garage (workshop)") : "Individual mechanic (doorstep only)";
    const sum = data.summary || { byStatus: {}, revenue: 0, doorstep: 0, acceptanceRate: null };
    const hideReview = async r => {
        const reason = await confirm({ title: "Hide this review?", message: "It won't be shown to customers or counted in the rating.", input: { label: "Reason (internal)", required: true, multiline: false }, confirmText: "Hide", danger: true });
        if (!reason) return;
        try { const res = await api(`/admin/reviews/${r.id}/hide`, { method: "POST", body: { reason } }); toast(res.message); setData(d => ({ ...d, reviews: d.reviews.map(x => (x.id === r.id ? res.booking : x)) })); } catch (err) { toast(err.message, true); }
    };
    const unhideReview = async r => {
        try { const res = await api(`/admin/reviews/${r.id}/unhide`, { method: "POST" }); toast(res.message); setData(d => ({ ...d, reviews: d.reviews.map(x => (x.id === r.id ? res.booking : x)) })); } catch (err) { toast(err.message, true); }
    };

    return (
        <Modal open onClose={onClose} contentClassName="pt-modal wide">
            <div className="pt-row between">
                <div>
                    <span className="pt-label">{typeLabel}</span>
                    <h2>{g.garageName}</h2>
                </div>
                <StatusBadge status={g.approvalStatus} />
            </div>
            <div className="pt-tabs" role="tablist">
                {[["details", "Details"], ["performance", `Performance (${data.bookingCount})`], ["reviews", `Reviews (${(data.reviews || []).length})`]].map(([key, label]) => (
                    <button key={key} type="button" role="tab" aria-selected={tab === key} className={tab === key ? "active" : ""} onClick={() => setTab(key)}>{label}</button>
                ))}
            </div>

            {tab === "performance" && (
                <div className="pt-stack">
                    <div className="pt-grid cols-4">
                        {[["Bookings", data.bookingCount], ["Revenue", `₹${sum.revenue.toLocaleString("en-IN")}`], ["Doorstep jobs", sum.doorstep], ["Accepted / answered", sum.acceptanceRate === null ? "—" : `${sum.acceptanceRate}%`]].map(([label, value]) => (
                            <div className="pt-card pt-stat compact" key={label}><div><strong>{value}</strong><span>{label}</span></div></div>
                        ))}
                    </div>
                    {Object.keys(sum.byStatus).length > 0 && (
                        <div className="pt-card">
                            <span className="pt-label">All bookings</span><h2>By status</h2>
                            <BreakdownBars rows={Object.entries(sum.byStatus).map(([status, value]) => ({ label: STATUS_LABELS[status] || status, value, tone: TONES[status] }))} />
                        </div>
                    )}
                    <div className="pt-card">
                        <span className="pt-label">Latest</span><h2>Recent bookings</h2>
                        {(data.recentBookings || []).length ? (
                            <div className="pt-list">
                                {data.recentBookings.map(b => (
                                    <div className="pt-list-item" key={b.id}>
                                        <div className="pt-list-body"><strong>{b.customerName} · {b.service}</strong><span>{formatDate(b.confirmedDate || b.date)}{b.serviceMode === "doorstep" ? " · Doorstep" : ""}{b.status === "Completed" ? ` · ₹${(b.amount || 0).toLocaleString("en-IN")}` : ""}</span></div>
                                        <StatusBadge status={b.status} />
                                    </div>
                                ))}
                            </div>
                        ) : <p className="muted">No bookings yet.</p>}
                    </div>
                </div>
            )}

            {tab === "reviews" && (
                (data.reviews || []).length ? (
                    <div className="pt-list">
                        {data.reviews.map(r => (
                            <div className="pt-list-item" key={r.id}>
                                <div className="pt-list-body">
                                    <strong>{"★".repeat(r.rating)}{"☆".repeat(5 - r.rating)} · {r.customerName}{r.review.hidden ? " · hidden" : ""}</strong>
                                    <span>{r.review.comment || "(no comment)"}</span>
                                    {r.review.hidden && r.review.hiddenReason && <span>Hidden: {r.review.hiddenReason}</span>}
                                </div>
                                {r.review.hidden
                                    ? <button type="button" className="pt-btn sm" onClick={() => unhideReview(r)}>Show</button>
                                    : <button type="button" className="pt-btn sm danger" onClick={() => hideReview(r)}>Hide</button>}
                            </div>
                        ))}
                    </div>
                ) : <p className="muted">No reviews yet.</p>
            )}

            {tab === "details" && <>

            {g.approvalStatus === "rejected" && g.rejectionReason && <div className="pt-alert danger"><i className="fas fa-circle-xmark" /><div>Rejected: {g.rejectionReason}</div></div>}
            {g.approvalStatus === "suspended" && g.suspendedReason && <div className="pt-alert danger"><i className="fas fa-ban" /><div>Suspended: {g.suspendedReason}</div></div>}

            <div className="pt-grid cols-2">
                <div className="pt-stack">
                    <div className="pt-list">
                        {[
                            ["fa-user", "Owner", `${g.ownerName}${g.user ? ` · account: ${g.user.name} (${g.user.email})` : ""}`],
                            ["fa-phone", "Phone", g.phone],
                            ["fa-location-dot", "Address", `${g.address}${g.city ? `, ${g.city}` : ""}`],
                            ["fa-toolbox", "Works as", typeLabel],
                            ...(g.offersDoorstep ? [["fa-motorcycle", "Doorstep area", `Up to ${g.serviceRadiusKm} km · visit fee ₹${g.doorstepFee || 0}`]] : []),
                            ["fa-car-side", "Vehicles", (g.vehicleTypes || []).map(v => ({ car: "Cars", bike: "Bikes", commercial: "Commercial" }[v])).join(", ") || "—"],
                            ["fa-award", "Experience", g.experienceYears ? `${g.experienceYears} years` : "—"],
                            ["fa-calendar", "Submitted", formatDate(g.submittedAt)],
                            ["fa-receipt", "Bookings so far", String(data.bookingCount)]
                        ].map(([icon, label, value]) => (
                            <div className="pt-list-item" key={label}>
                                <div className="pt-list-icon"><i className={`fas ${icon}`} /></div>
                                <div className="pt-list-body"><span>{label}</span><strong>{value}</strong></div>
                            </div>
                        ))}
                    </div>
                    {g.description && <p className="muted">“{g.description}”</p>}
                </div>
                <MiniMap lat={g.lat} lng={g.lng} radiusKm={g.offersDoorstep ? g.serviceRadiusKm : 0} />
            </div>

            <h3 className="pt-group-title">Services ({g.services.length})</h3>
            {g.services.length ? (
                <div className="pt-row">{g.services.map(s => <span className="pt-chip" key={s.id}>{s.name} · {CATEGORY_LABELS[s.category]} · {priceRange(s.priceMin, s.priceMax)}</span>)}</div>
            ) : <p className="muted">No services listed yet.</p>}

            <h3 className="pt-group-title">Proof documents ({g.documents.length})</h3>
            <div className="pt-files">
                {g.documents.map(f => (
                    <button type="button" className="pt-file" key={f.id} onClick={() => setPreview(f)}>
                        <div className="thumb"><i className={`fas ${f.fileType === "application/pdf" ? "fa-file-pdf" : "fa-file-image"}`} /></div>
                        <span>{f.fileName}<small> · {formatSize(f.size)}</small></span>
                    </button>
                ))}
            </div>

            <h3 className="pt-group-title">Photos ({g.photos.length})</h3>
            {g.photos.length ? (
                <div className="pt-files">
                    {g.photos.map(f => (
                        <button type="button" className="pt-file" key={f.id} onClick={() => setPreview(f)}>
                            <div className="thumb"><AuthImage path={fileUrl(f)} alt={f.fileName} /></div>
                            <span>{f.fileName}</span>
                        </button>
                    ))}
                </div>
            ) : <p className="muted">No photos uploaded.</p>}

            </>}

            {preview && (
                <div className="pt-stack mt-1">
                    <div className="pt-row between"><strong>{preview.fileName}</strong><button type="button" className="pt-btn sm ghost" onClick={() => setPreview(null)}>Close preview</button></div>
                    <AuthPreview path={fileUrl(preview)} fileType={preview.fileType} name={preview.fileName} />
                </div>
            )}

            <div className="pt-modal-actions">
                <button type="button" className="pt-btn ghost" onClick={onClose}>Close</button>
                {g.approvalStatus === "pending" && <>
                    <button type="button" className="pt-btn danger" disabled={busy} onClick={reject}><i className="fas fa-xmark" /> Reject</button>
                    <button type="button" className="pt-btn success" disabled={busy} onClick={approve}><i className="fas fa-check" /> Approve</button>
                </>}
                {g.approvalStatus === "rejected" && <button type="button" className="pt-btn success" disabled={busy} onClick={approve}><i className="fas fa-check" /> Approve anyway</button>}
                {g.approvalStatus === "approved" && <button type="button" className="pt-btn danger" disabled={busy} onClick={suspend}><i className="fas fa-ban" /> Suspend</button>}
                {g.approvalStatus === "suspended" && <button type="button" className="pt-btn success" disabled={busy} onClick={reactivate}><i className="fas fa-rotate-left" /> Reactivate</button>}
            </div>
        </Modal>
    );
}
