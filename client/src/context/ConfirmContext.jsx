import { createContext, useCallback, useContext, useEffect, useRef, useState } from "react";

/**
 * A styled replacement for window.confirm / window.prompt.
 *
 *   const confirm = useConfirm();
 *   if (!(await confirm({ title: "Delete?", message: "...", danger: true }))) return;
 *   const reason = await confirm({ title: "Reject", input: { label: "Reason", required: true } });
 *   // -> string (input) | true | false/null when cancelled
 */
const ConfirmContext = createContext(() => Promise.resolve(false));

export function ConfirmProvider({ children }) {
    const [dialog, setDialog] = useState(null);
    const [value, setValue] = useState("");
    const [error, setError] = useState("");
    const resolver = useRef(null);
    const inputRef = useRef(null);

    const confirm = useCallback(options => new Promise(resolve => {
        resolver.current = resolve;
        setValue(options.input && options.input.defaultValue ? options.input.defaultValue : "");
        setError("");
        setDialog(typeof options === "string" ? { message: options } : options);
    }), []);

    const close = result => {
        setDialog(null);
        if (resolver.current) resolver.current(result);
        resolver.current = null;
    };

    const submit = event => {
        event.preventDefault();
        if (dialog.input) {
            const text = value.trim();
            if (dialog.input.required && text.length < (dialog.input.minLength || 1)) {
                setError(dialog.input.minLength ? `Please write at least ${dialog.input.minLength} characters.` : "This is required.");
                return;
            }
            close(text);
            return;
        }
        close(true);
    };

    useEffect(() => {
        if (!dialog) return undefined;
        const onKey = e => e.key === "Escape" && close(dialog.input ? null : false);
        document.addEventListener("keydown", onKey);
        const t = setTimeout(() => inputRef.current && inputRef.current.focus(), 30);
        return () => {
            document.removeEventListener("keydown", onKey);
            clearTimeout(t);
        };
    }, [dialog]); // eslint-disable-line react-hooks/exhaustive-deps

    return (
        <ConfirmContext.Provider value={confirm}>
            {children}
            {dialog && (
                <div className="an-dialog-backdrop" role="presentation" onMouseDown={e => e.target === e.currentTarget && close(dialog.input ? null : false)}>
                    <form className="an-dialog" role="alertdialog" aria-modal="true" aria-labelledby="an-dialog-title" onSubmit={submit}>
                        {dialog.danger && <div className="an-dialog-icon"><i className="fas fa-triangle-exclamation" /></div>}
                        <h2 id="an-dialog-title">{dialog.title || "Are you sure?"}</h2>
                        {dialog.message && <p>{dialog.message}</p>}
                        {dialog.input && (
                            <label className="an-dialog-field">
                                <span>{dialog.input.label}</span>
                                {dialog.input.multiline === false ? (
                                    <input ref={inputRef} type={dialog.input.type || "text"} value={value} placeholder={dialog.input.placeholder || ""}
                                        onChange={e => setValue(e.target.value)} maxLength={dialog.input.maxLength || 300} />
                                ) : (
                                    <textarea ref={inputRef} rows={3} value={value} placeholder={dialog.input.placeholder || ""}
                                        onChange={e => setValue(e.target.value)} maxLength={dialog.input.maxLength || 300} />
                                )}
                                {error && <small className="an-dialog-error">{error}</small>}
                            </label>
                        )}
                        <div className="an-dialog-actions">
                            <button type="button" className="an-btn an-btn-ghost" onClick={() => close(dialog.input ? null : false)}>{dialog.cancelText || "Cancel"}</button>
                            <button type="submit" className={`an-btn ${dialog.danger ? "an-btn-danger" : "an-btn-primary"}`}>{dialog.confirmText || "Confirm"}</button>
                        </div>
                    </form>
                </div>
            )}
        </ConfirmContext.Provider>
    );
}

export const useConfirm = () => useContext(ConfirmContext);
