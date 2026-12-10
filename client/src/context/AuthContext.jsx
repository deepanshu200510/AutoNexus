import { createContext, useCallback, useContext, useEffect, useMemo, useState } from "react";
import { api, clearToken, getToken, setToken } from "../api/client";
import { applyTheme } from "./ThemeContext";

const AuthContext = createContext(null);

// Where each kind of account lands after signing in.
export function homePathFor(user) {
    if (!user) return "/login";
    if (user.role === "admin") return "/admin";
    if (user.role === "mechanic") return "/mechanic";
    if (!user.profileComplete) return "/complete-profile";
    return "/dashboard";
}

export function AuthProvider({ children }) {
    const [user, setUser] = useState(null);
    const [loading, setLoading] = useState(Boolean(getToken()));

    // Restore the session from a saved token.
    useEffect(() => {
        if (!getToken()) return;
        let cancelled = false;
        api("/auth/me")
            .then(data => {
                if (cancelled) return;
                setUser(data.user);
                if (data.user.settings && data.user.settings.theme) applyTheme(data.user.settings.theme);
            })
            .catch(() => !cancelled && setUser(null))
            .finally(() => !cancelled && setLoading(false));
        return () => { cancelled = true; };
    }, []);

    // Any 401 (expired token, password reset elsewhere) or block signs out.
    useEffect(() => {
        const onUnauthorized = () => setUser(null);
        window.addEventListener("autonexus:unauthorized", onUnauthorized);
        return () => window.removeEventListener("autonexus:unauthorized", onUnauthorized);
    }, []);

    // Called after login, OTP verification or Google sign-in.
    const loginWithToken = useCallback((token, nextUser, remember = true) => {
        setToken(token, remember);
        setUser(nextUser);
        if (nextUser.settings && nextUser.settings.theme) applyTheme(nextUser.settings.theme);
        return nextUser;
    }, []);

    const login = useCallback(async (email, password, remember) => {
        const data = await api("/auth/login", { method: "POST", body: { email, password } });
        loginWithToken(data.token, data.user, remember);
        return data;
    }, [loginWithToken]);

    const loginWithGoogle = useCallback(async (credential, role) => {
        const data = await api("/auth/google", { method: "POST", body: { credential, role } });
        loginWithToken(data.token, data.user, true);
        return data;
    }, [loginWithToken]);

    const signup = useCallback(payload => api("/auth/signup", { method: "POST", body: payload }), []);

    const refreshUser = useCallback(async () => {
        const data = await api("/auth/me");
        setUser(data.user);
        return data.user;
    }, []);

    const logout = useCallback(() => {
        clearToken();
        setUser(null);
    }, []);

    const value = useMemo(
        () => ({ user, setUser, loading, login, loginWithGoogle, loginWithToken, signup, refreshUser, logout }),
        [user, loading, login, loginWithGoogle, loginWithToken, signup, refreshUser, logout]
    );
    return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export const useAuth = () => useContext(AuthContext);
