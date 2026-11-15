import { useEffect } from "react";

/**
 * Same structure the original pages used:
 *   <div class="modal show"><div class="modal-content">...</div></div>
 * Closes on backdrop click and (new) on the Escape key.
 */
export default function Modal({ open, onClose, id, contentClassName = "modal-content", closeClassName = "close", children, labelledBy }) {
    useEffect(() => {
        if (!open) return undefined;
        const onKey = event => event.key === "Escape" && onClose && onClose();
        document.addEventListener("keydown", onKey);
        return () => document.removeEventListener("keydown", onKey);
    }, [open, onClose]);

    if (!open) return null;

    return (
        <div className="modal show" id={id} role="dialog" aria-modal="true" aria-labelledby={labelledBy}
            onMouseDown={event => event.target === event.currentTarget && onClose && onClose()}>
            <div className={contentClassName}>
                {onClose && <button className={closeClassName} type="button" aria-label="Close" onClick={onClose}>&times;</button>}
                {children}
            </div>
        </div>
    );
}
