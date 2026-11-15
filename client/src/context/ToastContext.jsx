import { createContext, useCallback, useContext, useEffect, useRef, useState } from "react";

const ToastContext = createContext(() => {});

export function ToastProvider({ children }) {
    const [toast, setToast] = useState(null);
    const timer = useRef(null);

    const show = useCallback((message, error = false, duration = 2800) => {
        clearTimeout(timer.current);
        setToast({ message, error, key: Date.now() });
        timer.current = setTimeout(() => setToast(null), duration);
    }, []);

    useEffect(() => () => clearTimeout(timer.current), []);

    return (
        <ToastContext.Provider value={show}>
            {children}
            {toast && (
                <div key={toast.key} className={`an-toast${toast.error ? " an-toast-error" : ""}`} role={toast.error ? "alert" : "status"}>
                    {toast.message}
                </div>
            )}
        </ToastContext.Provider>
    );
}

// const toast = useToast();  toast("Saved");  toast("Failed", true);
export const useToast = () => useContext(ToastContext);
