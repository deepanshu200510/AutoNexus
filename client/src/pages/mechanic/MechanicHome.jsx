import { PortalHeader } from "../../components/PortalLayout";
import { BootScreen } from "../../components/AppLayout";
import GarageForm from "./GarageForm";
import Overview from "./Overview";
import { useGarage } from "./MechanicArea";

/**
 * /mechanic — what a mechanic sees depends on where their application is:
 * none → registration form, pending → dashboard with a set-up checklist,
 * rejected → reason + resubmit, suspended → contact support, approved → the dashboard.
 */
export default function MechanicHome() {
    const { garage, setGarage } = useGarage();

    if (garage === undefined) return <BootScreen />;

    if (!garage) {
        return (
            <>
                <PortalHeader eyebrow="Join AutoNexus" title="Register as a mechanic"
                    subtitle="Own a garage, work on your own and go to customers, or both. Our team checks every registration, usually within a day." />
                <div className="pt-alert"><i className="fas fa-circle-info" /><div>You'll need: your location (drop a pin on the map), a few photos, and at least one proof document such as a shop licence, GST certificate, Aadhaar or driving licence. You can set up services and hours right after submitting.</div></div>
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

    // pending: the normal dashboard with a "getting ready" checklist on top
    return <Overview />;
}
