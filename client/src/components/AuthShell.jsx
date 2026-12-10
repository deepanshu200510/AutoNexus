import usePageStyles from "../hooks/usePageStyles";
import authCss from "../styles/pages/auth-base.css?inline";
import loginCss from "../styles/pages/login.css?inline";

const PAGE_CSS = [authCss, loginCss];

/**
 * The split-screen layout of the Sign-in page, reused by the smaller auth
 * screens (verify email, forgot/reset password, complete profile).
 */
export default function AuthShell({ eyebrow, title, subtitle, visualTitle = "Your vehicle, under control.", visualText, children }) {
    usePageStyles(PAGE_CSS, { bodyClass: "login-page" });
    return (
        <main className="auth-shell">
            <section className="login-visual" aria-hidden="true">
                <div className="auth-brand">
                    <span className="auth-brand-mark"><i className="fa-solid fa-caret-up" /></span>
                    AUTONEXUS
                </div>
                <div className="login-copy">
                    <span className="login-eyebrow">AutoNexus account</span>
                    <h1>{visualTitle}</h1>
                    <p>{visualText || "Vehicle health, maintenance, documents, trusted garages and roadside help — in one place."}</p>
                </div>
            </section>
            <section className="login-form-panel">
                <div id="loginForm" className="an-auth-form">
                    <div className="login-form-header">
                        <span className="mini-label">{eyebrow}</span>
                        <h2>{title}</h2>
                        {subtitle && <p className="login-subtitle">{subtitle}</p>}
                    </div>
                    {children}
                </div>
            </section>
        </main>
    );
}
