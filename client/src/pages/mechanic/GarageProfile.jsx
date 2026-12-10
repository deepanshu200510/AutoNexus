import { PortalHeader, StatusBadge } from "../../components/PortalLayout";
import GarageForm from "./GarageForm";
import { useGarage } from "./MechanicArea";

export default function GarageProfile() {
    const { garage, setGarage } = useGarage();
    return (
        <>
            <PortalHeader eyebrow={garage.offersWorkshop ? "Your garage" : "Your profile"} title={garage.offersWorkshop ? "Garage profile" : "My profile"}
                subtitle="How you work, contact details, location, photos and documents.">
                <StatusBadge status={garage.approvalStatus} />
            </PortalHeader>
            <GarageForm garage={garage} mode="edit" onSaved={setGarage} />
        </>
    );
}
