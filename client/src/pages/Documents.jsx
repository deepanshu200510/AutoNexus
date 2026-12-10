import { useEffect, useMemo, useRef, useState } from "react";
import usePageStyles from "../hooks/usePageStyles";
import documentsCss from "../styles/pages/documents.css?inline";
import useApiData from "../hooks/useApiData";
import Modal from "../components/Modal";
import { NotificationBell, ProfileShortcut, TopSearch } from "../components/TopbarActions";
import { api, emitDataChanged, fetchBlob } from "../api/client";
import { useToast } from "../context/ToastContext";
import { useConfirm } from "../context/ConfirmContext";
import { daysUntil, formatDate, formatSize } from "../lib/format";

const CATEGORIES = [
    ["Insurance", "Insurance"], ["RC", "Registration (RC)"], ["PUC", "PUC"],
    ["License", "Driving License"], ["Service", "Service Record"], ["Other", "Other"]
];
const ICONS = { Insurance: "fa-shield-halved", RC: "fa-id-card", PUC: "fa-leaf", License: "fa-address-card", Service: "fa-screwdriver-wrench", Other: "fa-file" };
const ALLOWED_TYPES = ["application/pdf", "image/jpeg", "image/png"];
const ALLOWED_EXT = /\.(pdf|jpe?g|png)$/i;
const MAX_FILE = 10 * 1024 * 1024;

function expiryStatus(date) {
    const days = daysUntil(date);
    if (days === null) return { text: "No expiry", className: "expiry-valid" };
    if (days < 0) return { text: "Expired", className: "expiry-expired" };
    if (days === 0) return { text: "Expires today", className: "expiry-warning" };
    if (days <= 30) return { text: `${days} days left`, className: "expiry-warning" };
    return { text: `${days} days left`, className: "expiry-valid" };
}

const EMPTY_FORM = { name: "", category: "Insurance", vehicle: "", issue: "", expiry: "" };

function UploadModal({ open, editing, vehicles, onClose, onSaved }) {
    const toast = useToast();
    const [form, setForm] = useState(EMPTY_FORM);
    const [file, setFile] = useState(null);
    const [dragOver, setDragOver] = useState(false);
    const [error, setError] = useState("");
    const [busy, setBusy] = useState(false);
    const fileInput = useRef(null);

    useEffect(() => {
        if (!open) return;
        setFile(null);
        setError("");
        setForm(editing ? {
            name: editing.name || "",
            category: editing.category || "Other",
            vehicle: editing.vehicle || "",
            issue: editing.issue || "",
            expiry: editing.expiry || ""
        } : { ...EMPTY_FORM, vehicle: (vehicles.find(v => v.active) || vehicles[0] || {}).id || "" });
    }, [open, editing, vehicles]);

    const set = key => event => setForm(prev => ({ ...prev, [key]: event.target.value }));

    const handleFile = picked => {
        if (!picked) return;
        if (!ALLOWED_TYPES.includes(picked.type) || !ALLOWED_EXT.test(picked.name)) {
            toast("Only PDF, JPG, JPEG and PNG files are allowed.", true);
            return;
        }
        if (picked.size > MAX_FILE) {
            toast("File must be smaller than 10 MB.", true);
            return;
        }
        setFile(picked);
        setForm(prev => (prev.name ? prev : { ...prev, name: picked.name.replace(/\.[^/.]+$/, "") }));
    };

    const submit = async event => {
        event.preventDefault();
        if (!editing && !file) return setError("Please select a document.");
        if (!form.vehicle) return setError("Add a vehicle on the My Vehicles page first, then link the document to it.");
        if (form.issue && form.expiry && form.expiry < form.issue) return setError("Expiry date can't be before the issue date.");

        const body = new FormData();
        Object.entries(form).forEach(([key, value]) => body.append(key, value.trim ? value.trim() : value));
        if (file) body.append("file", file);

        setBusy(true);
        setError("");
        try {
            if (editing) await api(`/documents/${editing.id}`, { method: "PUT", form: body });
            else await api("/documents", { method: "POST", form: body });
            toast(editing ? "Document updated successfully." : "Document uploaded successfully.");
            onSaved();
        } catch (err) {
            setError(err.message);
        } finally {
            setBusy(false);
        }
    };

    return (
        <Modal open={open} onClose={onClose} id="uploadModal">
            <span className="section-label">DOCUMENT LOCKER</span>
            <h2 id="documentModalTitle">{editing ? "Edit Document" : "Upload Document"}</h2>
            <p className="modal-subtitle">Add an important vehicle document to your secure locker.</p>

            <form id="documentForm" onSubmit={submit}>
                {error && <div className="an-form-message an-error" role="alert">{error}</div>}
                <label>Document Name
                    <div className="input-wrap">
                        <i className="fas fa-file" />
                        <input id="documentName" type="text" placeholder="e.g. Creta Insurance Policy" required maxLength={120} value={form.name} onChange={set("name")} />
                    </div>
                </label>

                <div className="form-row">
                    <label>Category
                        <select id="documentCategory" required value={form.category} onChange={set("category")}>
                            {CATEGORIES.map(([value, label]) => <option key={value} value={value}>{label}</option>)}
                        </select>
                    </label>
                    <label>Vehicle
                        <select id="documentVehicle" required value={form.vehicle} onChange={set("vehicle")} disabled={!vehicles.length}>
                            {vehicles.length
                                ? vehicles.map(v => <option key={v.id} value={v.id}>{v.name}{v.number ? ` - ${v.number}` : ""}</option>)
                                : <option value="">Add a vehicle first</option>}
                        </select>
                    </label>
                </div>

                <div className="form-row">
                    <label>Issue Date<input id="issueDate" type="date" value={form.issue} onChange={set("issue")} /></label>
                    <label>Expiry Date<input id="expiryDate" type="date" min={form.issue || undefined} value={form.expiry} onChange={set("expiry")} /></label>
                </div>

                {/* The <label> opens the file picker by itself. The old page ALSO called
                    input.click() on the same click, so the picker could open twice. */}
                <label>Select File
                    <div className={`file-drop${dragOver ? " dragover" : ""}`} id="fileDrop" role="button" tabIndex={0}
                        onKeyDown={e => {
                            if (e.key === "Enter" || e.key === " ") {
                                e.preventDefault();
                                if (fileInput.current) fileInput.current.click();
                            }
                        }}
                        onDragOver={e => { e.preventDefault(); setDragOver(true); }}
                        onDragLeave={() => setDragOver(false)}
                        onDrop={e => { e.preventDefault(); setDragOver(false); handleFile(e.dataTransfer.files[0]); }}>
                        <i className="fas fa-cloud-arrow-up" />
                        <strong id="fileName">{file ? file.name : editing ? `${editing.fileName} (keep existing file)` : "Choose a file"}</strong>
                        <span>PDF, JPG, JPEG or PNG • Max 10 MB</span>
                        <input ref={fileInput} id="documentFile" type="file" accept=".pdf,.jpg,.jpeg,.png,application/pdf,image/jpeg,image/png"
                            onChange={e => { handleFile(e.target.files[0]); e.target.value = ""; }} />
                    </div>
                </label>

                <button className="save-btn" type="submit" disabled={busy}>
                    <i className="fas fa-upload" /> {busy ? "Saving..." : "Save Document"}
                </button>
            </form>
        </Modal>
    );
}

function PreviewModal({ doc, onClose, onDownload }) {
    const [state, setState] = useState({ loading: true, url: null, error: null });

    useEffect(() => {
        let url = null;
        let cancelled = false;
        fetchBlob(`/documents/${doc.id}/file`)
            .then(blob => {
                if (cancelled) return;
                url = URL.createObjectURL(blob);
                setState({ loading: false, url, error: null });
            })
            .catch(err => !cancelled && setState({ loading: false, url: null, error: err.message }));
        return () => {
            cancelled = true;
            if (url) URL.revokeObjectURL(url);
        };
    }, [doc.id]);

    let content;
    if (state.loading) {
        content = <div className="preview-message"><i className="fas fa-spinner fa-spin" /><p>Loading document...</p></div>;
    } else if (state.error) {
        content = (
            <div className="preview-message">
                <i className="fas fa-file-circle-question" />
                <h3>Preview unavailable</h3>
                <p>{state.error}</p>
            </div>
        );
    } else if (doc.fileType === "application/pdf") {
        content = <iframe src={state.url} title={doc.name} />;
    } else if (doc.fileType.startsWith("image/")) {
        content = <img src={state.url} alt={doc.name} />;
    } else {
        content = (
            <div className="preview-message">
                <i className="fas fa-file" />
                <p>Preview is not available for this file type.</p>
                <button className="primary-btn" type="button" onClick={() => onDownload(doc)}>Download</button>
            </div>
        );
    }

    return (
        <Modal open onClose={onClose} id="previewModal" contentClassName="preview-content">
            <div id="previewArea">{content}</div>
        </Modal>
    );
}

export default function Documents() {
    usePageStyles(documentsCss);
    const toast = useToast();
    const confirm = useConfirm();
    const { data, loading } = useApiData("/documents", { initial: { documents: [], storage: { used: 0, limit: 100 * 1024 * 1024 } } });
    const { data: vehicleData } = useApiData("/vehicles", { initial: { vehicles: [] } });
    const documents = (data && data.documents) || [];
    const storage = (data && data.storage) || { used: 0, limit: 100 * 1024 * 1024 };
    const vehicles = (vehicleData && vehicleData.vehicles) || [];

    const [query, setQuery] = useState("");
    const [category, setCategory] = useState("all");
    const [vehicleFilter, setVehicleFilter] = useState("all");
    const [modal, setModal] = useState({ open: false, editing: null });
    const [preview, setPreview] = useState(null);

    const filtered = useMemo(() => {
        const q = query.trim().toLowerCase();
        return documents.filter(d =>
            [d.name, d.vehicleName, d.fileName, d.category].join(" ").toLowerCase().includes(q) &&
            (category === "all" || d.category === category) &&
            (vehicleFilter === "all" || d.vehicle === vehicleFilter));
    }, [documents, query, category, vehicleFilter]);

    const valid = documents.filter(d => { const days = daysUntil(d.expiry); return days === null || days > 30; }).length;
    const expiring = documents.filter(d => { const days = daysUntil(d.expiry); return days !== null && days >= 0 && days <= 30; }).length;
    const expired = documents.filter(d => { const days = daysUntil(d.expiry); return days !== null && days < 0; }).length;
    const usedMB = storage.used / (1024 * 1024);
    const limitMB = storage.limit / (1024 * 1024);

    const upcoming = documents
        .filter(d => { const days = daysUntil(d.expiry); return days !== null && days >= 0 && days <= 90; })
        .sort((a, b) => daysUntil(a.expiry) - daysUntil(b.expiry))
        .slice(0, 4);

    const download = async doc => {
        try {
            const blob = await fetchBlob(`/documents/${doc.id}/file`, { download: 1 });
            const url = URL.createObjectURL(blob);
            const link = document.createElement("a");
            link.href = url;
            link.download = doc.fileName;
            document.body.appendChild(link);
            link.click();
            link.remove();
            setTimeout(() => URL.revokeObjectURL(url), 1000);
        } catch (err) {
            toast(err.message, true);
        }
    };

    const remove = async doc => {
        if (!(await confirm({ title: `Delete "${doc.name}"?`, message: "The file is removed from your document locker for good.", confirmText: "Delete", danger: true }))) return;
        try {
            await api(`/documents/${doc.id}`, { method: "DELETE" });
            toast("Document deleted.");
            emitDataChanged();
        } catch (err) {
            toast(err.message, true);
        }
    };

    return (
        <>
            <main className="dashboard">
                <header className="topbar">
                    <div className="welcome">
                        <span className="eyebrow">VEHICLE LOCKER</span>
                        <h1>Documents</h1>
                        <p>Keep your vehicle documents safe, organised and easy to access.</p>
                    </div>
                    <div className="top-right">
                        <TopSearch value={query} onChange={setQuery} />
                        <NotificationBell />
                        <ProfileShortcut />
                    </div>
                </header>

                <section className="overview">
                    <div className="overview-card">
                        <div className="overview-icon"><i className="fas fa-folder-open" /></div>
                        <div><strong id="documentCount">{documents.length}</strong><span>Total Documents</span></div>
                    </div>
                    <div className="overview-card">
                        <div className="overview-icon"><i className="fas fa-shield-halved" /></div>
                        <div><strong id="validCount">{valid}</strong><span>Valid Documents</span></div>
                    </div>
                    <div className="overview-card">
                        <div className="overview-icon"><i className="fas fa-calendar-xmark" /></div>
                        <div>
                            <strong id="expiryCount">{expiring}</strong>
                            <span>Expiring Soon{expired ? ` • ${expired} expired` : ""}</span>
                        </div>
                    </div>
                    <div className="overview-card">
                        <div className="overview-icon"><i className="fas fa-cloud-arrow-up" /></div>
                        <div><strong id="storageCount">{usedMB < 1 ? `${Math.round(storage.used / 1024)} KB` : `${usedMB.toFixed(1)} MB`}</strong><span>Locker Storage</span></div>
                    </div>
                </section>

                <section className="page-heading">
                    <div>
                        <span className="section-label">DOCUMENT LOCKER</span>
                        <h2>My Documents</h2>
                    </div>
                    <button className="primary-btn" id="uploadBtn" type="button" onClick={() => setModal({ open: true, editing: null })}>
                        <i className="fas fa-plus" /> Upload Document
                    </button>
                </section>

                <div className="toolbar">
                    <div className="document-search">
                        <i className="fas fa-search" />
                        <input id="documentSearch" type="text" placeholder="Search documents, vehicle or registration..." value={query} onChange={e => setQuery(e.target.value)} />
                    </div>
                    <select id="categoryFilter" value={category} onChange={e => setCategory(e.target.value)} aria-label="Filter by category">
                        <option value="all">All Categories</option>
                        {CATEGORIES.map(([value, label]) => <option key={value} value={value}>{label}</option>)}
                    </select>
                    <select id="vehicleFilter" value={vehicleFilter} onChange={e => setVehicleFilter(e.target.value)} aria-label="Filter by vehicle">
                        <option value="all">All Vehicles</option>
                        {vehicles.map(v => <option key={v.id} value={v.id}>{v.name}{v.number ? ` - ${v.number}` : ""}</option>)}
                    </select>
                </div>

                <section id="documentContainer" className="document-grid">
                    {!filtered.length ? (
                        <div className="empty-state">
                            <i className="fas fa-folder-open" />
                            <h3>{loading ? "Loading your locker..." : "No documents found"}</h3>
                            <p>Try another filter or upload a new document.</p>
                        </div>
                    ) : filtered.map(doc => {
                        const status = expiryStatus(doc.expiry);
                        return (
                            <article className="document-card" key={doc.id}>
                                <div className="document-top">
                                    <div className="document-icon"><i className={`fas ${ICONS[doc.category] || "fa-file"}`} /></div>
                                    <span className="document-type">{doc.category}</span>
                                </div>
                                <h3>{doc.name}</h3>
                                <p className="vehicle"><i className="fas fa-car" /> {doc.vehicleName || "—"}</p>
                                <div className="document-info">
                                    <div className="info-box"><span>Issue Date</span><strong>{formatDate(doc.issue, "Not specified")}</strong></div>
                                    <div className="info-box"><span>Expiry</span><strong className={status.className}>{status.text}</strong></div>
                                    <div className="info-box"><span>File</span><strong title={doc.fileName}>{doc.fileName}</strong></div>
                                    <div className="info-box"><span>Size</span><strong>{formatSize(doc.size)}</strong></div>
                                </div>
                                <div className="document-actions">
                                    <button type="button" onClick={() => setPreview(doc)}><i className="fas fa-eye" /> View</button>
                                    <button type="button" onClick={() => download(doc)}><i className="fas fa-download" /> Download</button>
                                    <button type="button" onClick={() => setModal({ open: true, editing: doc })}><i className="fas fa-pen" /> Edit</button>
                                    <button type="button" className="delete" aria-label={`Delete ${doc.name}`} onClick={() => remove(doc)}><i className="fas fa-trash" /></button>
                                </div>
                            </article>
                        );
                    })}
                </section>

                <section className="bottom-grid">
                    <div className="panel">
                        <div className="panel-header">
                            <div>
                                <span className="section-label">EXPIRY TRACKER</span>
                                <h2>Upcoming Expiries</h2>
                            </div>
                            <i className="fas fa-calendar-days" />
                        </div>
                        <div id="expiryList">
                            {upcoming.length ? upcoming.map(d => {
                                const days = daysUntil(d.expiry);
                                return (
                                    <div className="expiry-row" key={d.id}>
                                        <div className="expiry-icon"><i className={`fas ${ICONS[d.category] || "fa-file"}`} /></div>
                                        <div>
                                            <strong>{d.name}</strong>
                                            <p>{d.vehicleName || "—"} • {formatDate(d.expiry)}</p>
                                        </div>
                                        <span className="expiry-badge">{days === 0 ? "Today" : `${days} days`}</span>
                                    </div>
                                );
                            }) : (
                                <div className="expiry-row">
                                    <div className="expiry-icon"><i className="fas fa-check" /></div>
                                    <div>
                                        <strong>No upcoming expiries</strong>
                                        <p>Your documents are up to date.</p>
                                    </div>
                                </div>
                            )}
                        </div>
                    </div>

                    <div className="panel locker-panel">
                        <div className="panel-header">
                            <div>
                                <span className="section-label">SECURE LOCKER</span>
                                <h2>Document Safety</h2>
                            </div>
                            <i className="fas fa-lock" />
                        </div>
                        <div className="security-item">
                            {/* fa-shield-check isn't a Font Awesome Free icon, so it rendered blank. */}
                            <div className="security-icon"><i className="fas fa-shield-halved" /></div>
                            <div>
                                <strong>Organised &amp; Protected</strong>
                                <p>Your files are stored on the AutoNexus server and only your signed-in account can open them.</p>
                            </div>
                        </div>
                        <div className="storage-bar">
                            <div id="storageBar" style={{ width: `${Math.min(100, (storage.used / storage.limit) * 100)}%` }} />
                        </div>
                        <div className="storage-info">
                            <span id="storageText">{usedMB.toFixed(1)} MB used</span>
                            <span>{Math.round(limitMB)} MB</span>
                        </div>
                    </div>
                </section>
            </main>

            <UploadModal open={modal.open} editing={modal.editing} vehicles={vehicles}
                onClose={() => setModal({ open: false, editing: null })}
                onSaved={() => { setModal({ open: false, editing: null }); emitDataChanged(); }} />

            {preview && <PreviewModal doc={preview} onClose={() => setPreview(null)} onDownload={download} />}
        </>
    );
}
