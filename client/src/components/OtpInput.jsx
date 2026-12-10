import { useRef } from "react";

// Six separate boxes; supports typing, backspace, arrow keys and pasting the whole code.
export default function OtpInput({ value, onChange, length = 6, disabled = false, autoFocus = true }) {
    const refs = useRef([]);
    const digits = Array.from({ length }, (_, i) => value[i] || "");

    const setAt = (index, digit) => {
        const next = digits.slice();
        next[index] = digit;
        onChange(next.join("").slice(0, length));
    };

    const handleChange = (index, raw) => {
        const clean = raw.replace(/\D/g, "");
        if (!clean) return setAt(index, "");
        if (clean.length > 1) {
            // Pasted or autofilled several digits
            const merged = (digits.slice(0, index).join("") + clean).slice(0, length);
            onChange(merged);
            const target = Math.min(merged.length, length - 1);
            refs.current[target] && refs.current[target].focus();
            return;
        }
        setAt(index, clean);
        if (index < length - 1) refs.current[index + 1].focus();
    };

    const handleKey = (index, event) => {
        if (event.key === "Backspace" && !digits[index] && index > 0) {
            setAt(index - 1, "");
            refs.current[index - 1].focus();
        } else if (event.key === "ArrowLeft" && index > 0) refs.current[index - 1].focus();
        else if (event.key === "ArrowRight" && index < length - 1) refs.current[index + 1].focus();
    };

    return (
        <div className="an-otp" role="group" aria-label="Verification code">
            {digits.map((digit, i) => (
                <input key={i} ref={el => { refs.current[i] = el; }} inputMode="numeric" autoComplete={i === 0 ? "one-time-code" : "off"}
                    maxLength={length} value={digit} disabled={disabled} autoFocus={autoFocus && i === 0} aria-label={`Digit ${i + 1}`}
                    onChange={e => handleChange(i, e.target.value)} onKeyDown={e => handleKey(i, e)} onFocus={e => e.target.select()} />
            ))}
        </div>
    );
}
