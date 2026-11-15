import { useEffect, useState } from "react";
import { fetchBlob } from "../api/client";

// Files behind login can't be loaded with a plain <img src>, so fetch them with the token.
export function useAuthBlobUrl(path) {
    const [url, setUrl] = useState(null);
    const [error, setError] = useState(null);
    useEffect(() => {
        if (!path) return undefined;
        let objectUrl = null;
        let cancelled = false;
        setUrl(null);
        setError(null);
        fetchBlob(path)
            .then(blob => {
                if (cancelled) return;
                objectUrl = URL.createObjectURL(blob);
                setUrl(objectUrl);
            })
            .catch(err => !cancelled && setError(err.message));
        return () => {
            cancelled = true;
            if (objectUrl) URL.revokeObjectURL(objectUrl);
        };
    }, [path]);
    return { url, error };
}

export function AuthImage({ path, alt = "", className, fallbackIcon = "fa-image" }) {
    const { url, error } = useAuthBlobUrl(path);
    if (error) return <i className={`fas ${fallbackIcon}`} title={error} />;
    if (!url) return <i className="fas fa-spinner fa-spin" />;
    return <img src={url} alt={alt} className={className} />;
}

// Full preview: PDF in an iframe, images inline.
export function AuthPreview({ path, fileType, name }) {
    const { url, error } = useAuthBlobUrl(path);
    if (error) return <div className="pt-empty"><i className="fas fa-file-circle-question" /><strong>Preview unavailable</strong>{error}</div>;
    if (!url) return <div className="pt-empty"><i className="fas fa-spinner fa-spin" />Loading…</div>;
    if (fileType === "application/pdf") return <iframe className="pt-preview" src={url} title={name} />;
    return <img className="pt-preview-img" src={url} alt={name} />;
}
