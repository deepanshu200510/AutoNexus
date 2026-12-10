import { useEffect, useState } from "react";
import MapPicker from "../../components/MapPicker";
import Modal from "../../components/Modal";
import { AuthImage, AuthPreview } from "../../components/AuthFile";
import { api, emitDataChanged } from "../../api/client";
import { useToast } from "../../context/ToastContext";
import { useConfirm } from "../../context/ConfirmContext";
import { formatSize } from "../../lib/format";

export const SERVICE_CATEGORIES = [
    ["car_repair", "Car Repair"], ["engine", "Engine"], ["tyres", "Tyres"], ["battery", "Battery"], ["oil", "Oil / Service"],
    ["ac", "AC"], ["electrical", "Electrical"], ["body", "Body / Paint"], ["car_wash", "Car Wash"], ["towing", "Towing"], ["other", "Other"]
];

const STARTER_SERVICES = [
    { name: "General Service", category: "oil", priceMin: 2500, priceMax: 4500, durationMins: 120 },
    { name: "Tyre Puncture Repair", category: "tyres", priceMin: 150, priceMax: 400, durationMins: 30 }
];

const MAX_FILE = 10 * 1024 * 1024;

function FilePicker({ label, hint, accept, multiple = true, files, onChange, max, onError }) {
    const add = list => {
        const picked = Array.from(list || []).filter(f => {
            if (f.size > MAX_FILE) {
                onError(`${f.name} is larger than 10 MB.`);
                return false;
            }
            return true;
        });
        onChange([...files, ...picked].slice(0, max));
    };
    return (
        <div className="pt-field">
            <span>{label} <small>{hint}</small></span>
            <label className="pt-drop" onDragOver={e => e.preventDefault()} onDrop={e => { e.preventDefault(); add(e.dataTransfer.files); }}>
                <i className="fas fa-cloud-arrow-up" /> Click or drop files here
                <input type="file" accept={accept} multiple={multiple} onChange={e => { add(e.target.files); e.target.value = ""; }} />
            </label>
            {files.length > 0 && (
                <div className="pt-row mt-1">
                    {files.map((f, i) => (
                        <span className="pt-chip" key={`${f.name}-${i}`}>
                            <i className="fas fa-paperclip" /> {f.name} ({formatSize(f.size)})
                            <button type="button" className="an-link-btn" aria-label={`Remove ${f.name}`} onClick={() => onChange(files.filter((_, j) => j !== i))}>×</button>
                        </span>
                    ))}
                </div>
            )}
        </div>
    );
}

/**
 * Garage application (new) and garage profile editing (existing).
 * mode: "apply" | "resubmit" | "edit"
 */
export default function GarageForm({ garage, mode = "apply", onSaved }) {
    const toast = useToast();
    const confirm = useConfirm();
    const [form, setForm] = useState({
        garageName: "", ownerName: "", phone: "", description: "", address: "", city: "", lat: undefined, lng: undefined,
        offersWorkshop: true, offersDoorstep: false, serviceRadiusKm: 8, doorstepFee: 0, experienceYears: "", vehicleTypes: ["car"]
    });
    const [services, setServices] = useState(STARTER_SERVICES);
    const [photos, setPhotos] = useState([]);
    const [documents, setDocuments] = useState([]);
    const [error, setError] = useState("");
    const [busy, setBusy] = useState(false);
    const [preview, setPreview] = useState(null);

    useEffect(() => {
        if (!garage) return;
        setForm({
            garageName: garage.garageName || "", ownerName: garage.ownerName || "", phone: garage.phone || "",
            description: garage.description || "", address: garage.address || "", city: garage.city || "", lat: garage.lat, lng: garage.lng,
            offersWorkshop: garage.offersWorkshop !== false, offersDoorstep: Boolean(garage.offersDoorstep),
            serviceRadiusKm: garage.serviceRadiusKm || 8, doorstepFee: garage.doorstepFee || 0,
            experienceYears: garage.experienceYears || "", vehicleTypes: garage.vehicleTypes && garage.vehicleTypes.length ? garage.vehicleTypes : ["car"]
        });
        if (garage.services && garage.services.length) setServices(garage.services.map(s => ({ name: s.name, category: s.category, priceMin: s.priceMin, priceMax: s.priceMax, durationMins: s.durationMins })));
    }, [garage]);

    const set = key => e => setForm(prev => ({ ...prev, [key]: e.target.value }));
    const toggle = key => setForm(prev => ({ ...prev, [key]: !prev[key] }));
    const toggleVehicle = v => setForm(prev => ({ ...prev, vehicleTypes: prev.vehicleTypes.includes(v) ? prev.vehicleTypes.filter(x => x !== v) : [...prev.vehicleTypes, v] }));
    const mobileOnly = form.offersDoorstep && !form.offersWorkshop;
    const editingServices = mode !== "edit";

    const onPin = ({ lat, lng, address, city }) => {
        setForm(prev => ({
            ...prev, lat, lng,
            address: address && (!prev.address || prev.address === prev._autoAddress) ? address : prev.address,
            city: city && !prev.city ? city : prev.city,
            _autoAddress: address || prev._autoAddress
        }));
    };

    const removeExisting = async file => {
        if (!(await confirm({ title: `Remove ${file.fileName}?`, message: "This file will be deleted from your application.", danger: true, confirmText: "Remove" }))) return;
        try {
            await api(`/mechanic/garage/files/${file.id}`, { method: "DELETE" });
            emitDataChanged();
            toast("File removed.");
        } catch (err) {
            toast(err.message, true);
        }
    };

    const submit = async e => {
        e.preventDefault();
        setError("");
        if (!form.offersWorkshop && !form.offersDoorstep) return setError("Choose how you work: a workshop customers visit, going to customers, or both.");
        if (form.offersWorkshop && !form.garageName.trim()) return setError("Please enter your garage name.");
        if (!form.ownerName.trim() || !form.phone.trim() || !form.address.trim()) return setError(`Please fill in your name, phone and ${mobileOnly ? "base area" : "address"}.`);
        if (!form.vehicleTypes.length) return setError("Choose at least one vehicle type you work on.");
        if (!Number.isFinite(form.lat)) return setError(mobileOnly ? "Please drop a pin on the map where you usually start from." : "Please drop a pin on the map at your garage's location.");
        const existingDocs = garage ? garage.documents.length : 0;
        if (mode === "apply" && !documents.length) return setError("Please upload at least one proof document (shop licence, GST certificate, Aadhaar or similar).");
        if (mode === "resubmit" && existingDocs + documents.length === 0) return setError("Please upload at least one proof document.");
        if (editingServices && services.some(s => !s.name.trim())) return setError("Every service needs a name (or remove the empty row).");

        const body = new FormData();
        ["garageName", "ownerName", "phone", "description", "address", "city", "lat", "lng", "offersWorkshop", "offersDoorstep", "serviceRadiusKm", "doorstepFee"].forEach(k => body.append(k, typeof form[k] === "string" ? form[k].trim() : form[k]));
        body.append("experienceYears", form.experienceYears === "" ? 0 : form.experienceYears);
        body.append("vehicleTypes", JSON.stringify(form.vehicleTypes));
        if (editingServices) body.append("services", JSON.stringify(services));
        photos.forEach(f => body.append("photos", f));
        documents.forEach(f => body.append("documents", f));

        setBusy(true);
        try {
            const data = mode === "apply"
                ? await api("/mechanic/garage", { method: "POST", form: body })
                : await api("/mechanic/garage", { method: "PUT", form: body });
            setPhotos([]);
            setDocuments([]);
            toast(data.message);
            emitDataChanged();
            if (onSaved) onSaved(data.garage);
        } catch (err) {
            setError(err.message);
        } finally {
            setBusy(false);
        }
    };

    return (
        <form className="pt-stack" onSubmit={submit}>
            {error && <div className="pt-alert danger" role="alert"><i className="fas fa-circle-exclamation" />{error}</div>}

            <section className="pt-card">
                <div className="pt-card-head"><div><span className="pt-label">Step 1</span><h2>How do you work?</h2><p>Pick one or both. Individual mechanics don't need a garage: choose "I go to the customer".</p></div></div>
                <div className="pt-mode-cards">
                    <button type="button" className={`pt-mode-card${form.offersWorkshop ? " selected" : ""}`} aria-pressed={form.offersWorkshop} onClick={() => toggle("offersWorkshop")}>
                        <i className="fas fa-store" />
                        <strong>I have a garage / workshop</strong>
                        <small>Customers bring their vehicle to you.</small>
                        <span className="pt-check"><i className="fas fa-check" /></span>
                    </button>
                    <button type="button" className={`pt-mode-card${form.offersDoorstep ? " selected" : ""}`} aria-pressed={form.offersDoorstep} onClick={() => toggle("offersDoorstep")}>
                        <i className="fas fa-motorcycle" />
                        <strong>I go to the customer</strong>
                        <small>Doorstep service at their home, office or roadside.</small>
                        <span className="pt-check"><i className="fas fa-check" /></span>
                    </button>
                </div>
                {form.offersDoorstep && (
                    <div className="pt-form-grid mt-2">
                        <label className="pt-field"><span>How far will you travel? <small>({form.serviceRadiusKm} km)</small></span>
                            <div className="pt-chip-row">
                                {[3, 5, 8, 12, 20].map(km => (
                                    <button type="button" key={km} className={`pt-chip-btn${Number(form.serviceRadiusKm) === km ? " selected" : ""}`} onClick={() => setForm(prev => ({ ...prev, serviceRadiusKm: km }))}>{km} km</button>
                                ))}
                            </div>
                        </label>
                        <label className="pt-field"><span>Visit fee <small>(₹, added to doorstep jobs; 0 = free)</small></span><input type="number" min="0" step="10" value={form.doorstepFee} onChange={set("doorstepFee")} /></label>
                    </div>
                )}
                <div className="pt-form-grid mt-2">
                    <div className="pt-field"><span>Vehicles you work on</span>
                        <div className="pt-chip-row">
                            {[["car", "fa-car", "Cars"], ["bike", "fa-motorcycle", "Bikes / scooters"], ["commercial", "fa-truck", "Commercial"]].map(([v, icon, label]) => (
                                <button type="button" key={v} className={`pt-chip-btn${form.vehicleTypes.includes(v) ? " selected" : ""}`} aria-pressed={form.vehicleTypes.includes(v)} onClick={() => toggleVehicle(v)}><i className={`fas ${icon}`} /> {label}</button>
                            ))}
                        </div>
                    </div>
                    <label className="pt-field"><span>Years of experience</span><input type="number" min="0" max="60" value={form.experienceYears} onChange={set("experienceYears")} placeholder="e.g. 5" /></label>
                </div>
            </section>

            <section className="pt-card">
                <div className="pt-card-head"><div><span className="pt-label">Step 2</span><h2>{mobileOnly ? "Your details" : "Garage details"}</h2><p>This is what customers see when they find you.</p></div></div>
                <div className="pt-form-grid">
                    <label className="pt-field"><span>{form.offersWorkshop ? "Garage name" : <>Business name <small>(optional; your name is used if empty)</small></>}</span><input required={form.offersWorkshop} maxLength={80} value={form.garageName} onChange={set("garageName")} placeholder={form.offersWorkshop ? "e.g. Raju Motors" : "e.g. Raju Mobile Mechanic"} /></label>
                    <label className="pt-field"><span>{mobileOnly ? "Your name" : "Owner name"}</span><input required maxLength={80} value={form.ownerName} onChange={set("ownerName")} placeholder="Your full name" /></label>
                    <label className="pt-field"><span>Phone</span><input required type="tel" value={form.phone} onChange={set("phone")} placeholder="Customers will call this" /></label>
                    <label className="pt-field"><span>City</span><input maxLength={80} value={form.city} onChange={set("city")} placeholder="e.g. Chandigarh" /></label>
                    <label className="pt-field full"><span>About you <small>(optional)</small></span><textarea maxLength={600} value={form.description} onChange={set("description")} placeholder="Specialities, brands you service, tools you carry…" /></label>
                </div>
            </section>

            <section className="pt-card">
                <div className="pt-card-head"><div><span className="pt-label">Step 3</span><h2>{mobileOnly ? "Where you start from" : "Location"}</h2>
                    <p>{mobileOnly
                        ? "Drop a pin where you usually start from. We only show customers your area, never the exact spot. It's used to find customers within your travel distance."
                        : "Drop a pin exactly on your garage so nearby customers and SOS calls can find you."}</p></div></div>
                <MapPicker lat={form.lat} lng={form.lng} onChange={onPin} />
                <label className="pt-field mt-2"><span>{mobileOnly ? "Base area" : "Full address"}</span><input required maxLength={200} value={form.address} onChange={set("address")} placeholder={mobileOnly ? "e.g. Sector 22, Chandigarh" : "Shop no., street, area"} /></label>
            </section>

            {editingServices && (
                <section className="pt-card">
                    <div className="pt-card-head">
                        <div><span className="pt-label">Step 4</span><h2>Services you offer</h2><p>Price range and roughly how long each job takes (used to manage how many customers you can take at once). You can change these later.</p></div>
                        <button type="button" className="pt-btn sm" onClick={() => setServices([...services, { name: "", category: "car_repair", priceMin: 0, priceMax: 0, durationMins: 60 }])}><i className="fas fa-plus" /> Add</button>
                    </div>
                    <div className="pt-stack">
                        {services.map((s, i) => (
                            <div className="pt-form-grid" key={i} style={{ gridTemplateColumns: "2fr 1.3fr 1fr 1fr 1fr auto", alignItems: "end" }}>
                                <label className="pt-field"><span>Service</span><input value={s.name} maxLength={60} onChange={e => setServices(services.map((x, j) => (j === i ? { ...x, name: e.target.value } : x)))} placeholder="e.g. Oil change" /></label>
                                <label className="pt-field"><span>Type</span>
                                    <select value={s.category} onChange={e => setServices(services.map((x, j) => (j === i ? { ...x, category: e.target.value } : x)))}>
                                        {SERVICE_CATEGORIES.map(([v, l]) => <option key={v} value={v}>{l}</option>)}
                                    </select>
                                </label>
                                <label className="pt-field"><span>Min ₹</span><input type="number" min="0" value={s.priceMin} onChange={e => setServices(services.map((x, j) => (j === i ? { ...x, priceMin: e.target.value } : x)))} /></label>
                                <label className="pt-field"><span>Max ₹</span><input type="number" min="0" value={s.priceMax} onChange={e => setServices(services.map((x, j) => (j === i ? { ...x, priceMax: e.target.value } : x)))} /></label>
                                <label className="pt-field"><span>Minutes</span><input type="number" min="15" max="600" step="15" value={s.durationMins} onChange={e => setServices(services.map((x, j) => (j === i ? { ...x, durationMins: e.target.value } : x)))} /></label>
                                <button type="button" className="pt-btn danger sm" aria-label="Remove service" onClick={() => setServices(services.filter((_, j) => j !== i))}><i className="fas fa-trash" /></button>
                            </div>
                        ))}
                        {!services.length && <p className="pt-help">No services yet — you can add them after approval too.</p>}
                    </div>
                </section>
            )}

            <section className="pt-card">
                <div className="pt-card-head"><div><span className="pt-label">{editingServices ? "Step 5" : "Files"}</span><h2>Photos & proof documents</h2><p>Documents (shop licence, GST, Aadhaar, driving licence…) are only seen by the AutoNexus team to verify you. Photos are shown to customers.</p></div></div>
                {garage && (garage.photos.length > 0 || garage.documents.length > 0) && (
                    <div className="pt-files" style={{ marginBottom: 16 }}>
                        {[...garage.photos, ...garage.documents].map(file => (
                            <div className="pt-file" key={file.id}>
                                <button type="button" className="thumb" style={{ border: 0, cursor: "pointer" }} onClick={() => setPreview(file)} aria-label={`Preview ${file.fileName}`}>
                                    {file.fileType.startsWith("image/") ? <AuthImage path={`/mechanic/garage/files/${file.id}`} alt={file.fileName} /> : <i className="fas fa-file-pdf" />}
                                </button>
                                <span title={file.fileName}>{file.kind === "photo" ? "📷" : "📄"} {file.fileName}</span>
                                <button type="button" className="pt-btn danger sm" onClick={() => removeExisting(file)}>Remove</button>
                            </div>
                        ))}
                    </div>
                )}
                <div className="pt-form-grid">
                    <FilePicker label={mobileOnly ? "Photos (you, your tools or van)" : "Garage photos"} hint="(JPG, PNG or WEBP, up to 6)" accept=".jpg,.jpeg,.png,.webp,image/jpeg,image/png,image/webp" files={photos} onChange={setPhotos} max={6} onError={msg => toast(msg, true)} />
                    <FilePicker label="Proof documents" hint={mode === "apply" ? "(required — PDF/JPG/PNG, up to 5)" : "(PDF/JPG/PNG)"} accept=".pdf,.jpg,.jpeg,.png,application/pdf,image/jpeg,image/png" files={documents} onChange={setDocuments} max={5} onError={msg => toast(msg, true)} />
                </div>
            </section>

            <div className="pt-row" style={{ justifyContent: "flex-end" }}>
                <button className="pt-btn primary" type="submit" disabled={busy}>
                    <i className={`fas ${mode === "edit" ? "fa-check" : "fa-paper-plane"}`} /> {busy ? "Saving…" : mode === "apply" ? "Submit for approval" : mode === "resubmit" ? "Resubmit for approval" : "Save changes"}
                </button>
            </div>

            <Modal open={Boolean(preview)} onClose={() => setPreview(null)} contentClassName="pt-modal wide">
                {preview && (
                    <>
                        <h2>{preview.fileName}</h2>
                        <p className="pt-subtitle">{preview.kind === "photo" ? "Garage photo" : "Proof document"} · {formatSize(preview.size)}</p>
                        <AuthPreview path={`/mechanic/garage/files/${preview.id}`} fileType={preview.fileType} name={preview.fileName} />
                    </>
                )}
            </Modal>
        </form>
    );
}
