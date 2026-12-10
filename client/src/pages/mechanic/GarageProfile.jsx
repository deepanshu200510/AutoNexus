import { PortalHeader, StatusBadge } from "../../components/PortalLayout";
import GarageForm from "./GarageForm";
import { useGarage } from "./MechanicArea";

export default function GarageProfile() {
    const { garage, setGarage } = useGarage();
    return (
        <>
            <PortalHeader eyebrow="Your garage" title="Garage profile" subtitle="Name, contact details, location and photos customers see.">
                <StatusBadge status={garage.approvalStatus} />
            </PortalHeader>
            <GarageForm garage={garage} mode="edit" onSaved={setGarage} />
        </>
    );
}
