import { useState } from "react";

/**
 * Password field with the show/hide eye. `variant="login"` renders the eye as
 * an <i> inside .input-box (login page), `variant="signup"` as the
 * .password-toggle button (signup page) - same markup as before.
 */
export default function PasswordInput({ id, value, onChange, placeholder, autoComplete, variant = "signup" }) {
    const [visible, setVisible] = useState(false);
    const label = visible ? "Hide password" : "Show password";

    const input = (
        <input type={visible ? "text" : "password"} id={id} placeholder={placeholder} autoComplete={autoComplete}
            required value={value} onChange={e => onChange(e.target.value)} />
    );

    if (variant === "login") {
        return (
            <div className="input-box password-box">
                <i className="fa fa-lock" />
                {input}
                <i className={`${visible ? "fa-regular fa-eye-slash" : "fa fa-eye"} togglePassword`} role="button" tabIndex={0}
                    aria-label={label} title={label}
                    onClick={() => setVisible(v => !v)} onKeyDown={e => e.key === "Enter" && setVisible(v => !v)} />
            </div>
        );
    }

    return (
        <div className="premium-input password-input">
            <i className="fa-solid fa-lock" />
            {input}
            <button type="button" className="password-toggle togglePassword" aria-label={label} title={label} onClick={() => setVisible(v => !v)}>
                <i className={visible ? "fa-regular fa-eye-slash" : "fa-regular fa-eye"} />
            </button>
        </div>
    );
}
