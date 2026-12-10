import { useState } from "react";
import { PortalHeader, StatusBadge } from "../../components/PortalLayout";
import { BootScreen } from "../../components/AppLayout";
import GarageForm from "./GarageForm";
import Overview from "./Overview";
import { useGarage } from "./MechanicArea";
import { formatDate } from "../../lib/format";

/**
 * /mechanic — what a mechanic sees depends on where their application is:
 * none → application form, pending → "under review", rejected → reason + resubmit,
 * suspended → contact support, approved → the dashboard.
 */
export default function MechanicHome() {
    const { garage, setGarage } = useGarage();
    const [editing, setEditing] = useState(false);

    if (garage === undefined) return <BootScreen />;

    if (!garage) {
        return (
            <>
                <PortalHeader eyebrow="Garage partner" title="Register your garage"
                    subtitle="Tell us about your garage. Our team checks every application before it goes live, usually within a day." />
                <div className="pt-alert"><i className="fas fa-circle-info" /><div>You'll need: garage address (drop a pin on the map), a few photos, and at least one proof document such as a shop licence, GST certificate or Aadhaar.</div></div>
                <GarageForm mode="apply" onSaved={setGarage} />
            </>
        );
    }

    if (garage.approvalStatus === "approved") return <Overview />;

    if (garage.approvalStatus === "suspended") {
        return (
            <div className="pt-status-screen">
                <div className="big-icon danger"><i className="fas fa-ban" /></div>
                <h1>{garage.garageName} is suspended</h1>
                <p>{garage.suspendedReason ? `Reason: ${garage.suspendedReason}` : "Your garage has been suspended by the AutoNexus team."}</p>
                <p>Customers can't see or book your garage right now. Contact <a href="mailto:support@autonexus.com">support@autonexus.com</a> to resolve this.</p>
            </div>
        );
    }

    if (garage.approvalStatus === "rejected") {
        return (
            <>
                <PortalHeader eyebrow="Garage partner" title="Your application needs changes" subtitle="Fix the issue below and resubmit. It goes straight back into the review queue." />
                <div className="pt-alert danger">
                    <i className="fas fa-circle-xmark" />
                    <div><strong>Reason from our team:</strong> {garage.rejectionReason || "No reason given."}</div>
                </div>
                <GarageForm garage={garage} mode="resubmit" onSaved={setGarage} />
            </>
        );
    }

    // pending
    return (
        <>
            <div className="pt-status-screen">
                <div className="big-icon"><i className="fas fa-hourglass-half" /></div>
                <h1>Application under review</h1>
                <p><strong>{garage.garageName}</strong> was submitted on {formatDate(garage.submittedAt)}. We'll email you as soon as it's approved, then this page becomes your garage dashboard.</p>
                <p><StatusBadge status="pending" /></p>
                {!editing && <button type="button" className="pt-btn" onClick={() => setEditing(true)}><i className="fas fa-pen" /> Edit application</button>}
            </div>
            {editing && <GarageForm garage={garage} mode="edit" onSaved={g => { setGarage(g); setEditing(false); }} />}
        </>
    );
}
