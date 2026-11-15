import { PortalHeader, StatusBadge } from "../../components/PortalLayout";
import useApiData from "../../hooks/useApiData";
import { api, emitDataChanged } from "../../api/client";
import { useToast } from "../../context/ToastContext";
import { useConfirm } from "../../context/ConfirmContext";
import { Empty, useAction } from "./shared";
import { useGarage } from "./MechanicArea";

const ago = date => {
    const mins = Math.round((Date.now() - new Date(date).getTime()) / 60000);
    if (mins < 1) return "just now";
    if (mins < 60) return `${mins} min ago`;
    return `${Math.floor(mins / 60)} h ${mins % 60} min ago`;
};

const mapsLink = loc => `https://www.google.com/maps/dir/?api=1&destination=${loc.latitude},${loc.longitude}`;

export default function SosAlerts() {
    const { garage, setGarage } = useGarage();
    const { data, loading } = useApiData("/mechanic/sos");
    const { run, busy } = useAction();
    const toast = useToast();
    const confirm = useConfirm();
    const nearby = (data && data.nearby) || [];
    const mine = (data && data.mine) || [];
    const active = mine.filter(e => e.status === "Assigned");
    const past = mine.filter(e => e.status !== "Assigned");

    const toggle = async () => {
        try {
            const res = await api("/mechanic/settings", { method: "PATCH", body: { acceptsSos: !garage.acceptsSos } });
            setGarage(res.garage);
            toast(res.garage.acceptsSos ? "You'll get SOS alerts from nearby customers." : "SOS alerts turned off.");
            emitDataChanged();
        } catch (err) {
            toast(err.message, true);
        }
    };

    const accept = async e => {
        const ok = await confirm({
            title: "Go help this customer?",
            message: `${e.type}, ${e.distance} km away. The customer gets your garage name and phone number straight away.`,
            confirmText: "Yes, I'm going"
        });
        if (ok) run(e.id, `/mechanic/sos/${e.id}/accept`);
    };

    return (
        <>
            <PortalHeader eyebrow="Emergency" title="SOS alerts" subtitle={`Stranded customers within ${data ? data.radiusKm : 15} km. The first garage to accept is assigned.`}>
                <label className="pt-switch" title="Receive SOS alerts">
                    <input type="checkbox" checked={Boolean(garage.acceptsSos)} onChange={toggle} />
                    <span className="track" />
                    <span>Accept SOS</span>
                </label>
            </PortalHeader>

            {!garage.acceptsSos && <div className="pt-alert warning"><i className="fas fa-bell-slash" /><div>SOS alerts are off. Turn on "Accept SOS" to see emergencies near your garage.</div></div>}

            {active.length > 0 && (
                <section className="pt-stack">
                    <h2 className="pt-group-title">You're helping</h2>
                    {active.map(e => (
                        <article className="pt-card pt-request sos-active" key={e.id}>
                            <div className="pt-request-top">
                                <div>
                                    <h3>🚨 {e.type}</h3>
                                    <div className="pt-request-meta">
                                        <span><i className="fas fa-user" /> {e.customerName || "Customer"}</span>
                                        {e.vehicleName && <span><i className="fas fa-car" /> {e.vehicleName} {e.vehicleNumber}</span>}
                                        {e.distance !== null && <span><i className="fas fa-location-dot" /> {e.distance} km</span>}
                                        <span><i className="fas fa-clock" /> accepted {ago(e.assignedAt)}</span>
                                    </div>
                                </div>
                                <StatusBadge status={e.status} />
                            </div>
                            {e.details && <p className="muted">“{e.details}”</p>}
                            <div className="pt-row">
                                {e.customerPhone && <a className="pt-btn primary" href={`tel:${e.customerPhone.replace(/\s+/g, "")}`}><i className="fas fa-phone" /> Call {e.customerPhone}</a>}
                                {e.location && <a className="pt-btn" href={mapsLink(e.location)} target="_blank" rel="noreferrer"><i className="fas fa-diamond-turn-right" /> Directions</a>}
                                <button type="button" className="pt-btn success" disabled={busy === e.id} onClick={() => run(e.id, `/mechanic/sos/${e.id}/resolve`)}><i className="fas fa-check" /> Mark resolved</button>
                            </div>
                        </article>
                    ))}
                </section>
            )}

            <section className="pt-stack">
                <h2 className="pt-group-title">Nearby emergencies</h2>
                {loading && !data ? <Empty icon="fa-spinner fa-spin" title="Checking…" /> : nearby.length ? (
                    <div className="pt-grid cols-2">
                        {nearby.map(e => (
                            <article className="pt-card pt-request" key={e.id}>
                                <div className="pt-request-top">
                                    <div>
                                        <h3>{e.type}</h3>
                                        <div className="pt-request-meta">
                                            <span><i className="fas fa-location-dot" /> {e.distance} km away</span>
                                            <span><i className="fas fa-clock" /> {ago(e.createdAt)}</span>
                                            {e.vehicleName && <span><i className="fas fa-car" /> {e.vehicleName}</span>}
                                        </div>
                                    </div>
                                    <StatusBadge status="Searching" label="Needs help" />
                                </div>
                                {e.details && <p className="muted">“{e.details}”</p>}
                                <div className="pt-row">
                                    <button type="button" className="pt-btn danger solid" disabled={Boolean(busy)} onClick={() => accept(e)}><i className="fas fa-truck-medical" /> Accept & help</button>
                                    <button type="button" className="pt-btn ghost" disabled={Boolean(busy)} onClick={() => run(e.id, `/mechanic/sos/${e.id}/decline`, {}, "Hidden from your list.")}>Can't help</button>
                                </div>
                            </article>
                        ))}
                    </div>
                ) : <Empty icon="fa-shield-heart" title="No emergencies nearby">You'll get a notification the moment someone near you requests SOS.</Empty>}
            </section>

            {past.length > 0 && (
                <section className="pt-card">
                    <div className="pt-card-head"><div><span className="pt-label">History</span><h2>SOS you handled</h2></div></div>
                    <div className="pt-list">
                        {past.map(e => (
                            <div className="pt-list-item" key={e.id}>
                                <div className="pt-list-icon"><i className="fas fa-truck-medical" /></div>
                                <div className="pt-list-body"><strong>{e.type}</strong><span>{e.customerName || "Customer"} · {new Date(e.assignedAt || e.createdAt).toLocaleString("en-IN", { day: "2-digit", month: "short", hour: "2-digit", minute: "2-digit" })}</span></div>
                                <StatusBadge status={e.status} />
                            </div>
                        ))}
                    </div>
                </section>
            )}
        </>
    );
}
