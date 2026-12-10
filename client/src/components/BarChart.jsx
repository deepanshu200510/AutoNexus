import { useMemo, useState } from "react";

/**
 * Small single-series bar chart (SVG). One series, so no legend: the card title names it.
 * data: [{ label, value, sub? }]   format: value -> display string
 * Hover / focus a bar to see its exact value.
 */
export default function BarChart({ data, format = v => String(v), height = 180, ariaLabel = "Bar chart", emptyText = "No data yet" }) {
    const [hover, setHover] = useState(null);
    const max = useMemo(() => Math.max(0, ...data.map(d => d.value)), [data]);
    const W = 600;
    const H = height;
    const pad = { top: 12, right: 8, bottom: 22, left: 40 };
    const innerW = W - pad.left - pad.right;
    const innerH = H - pad.top - pad.bottom;
    const step = innerW / Math.max(data.length, 1);
    const barW = Math.max(3, Math.min(26, step - 4));
    const niceMax = max <= 0 ? 1 : (() => { const p = 10 ** Math.floor(Math.log10(max)); return Math.ceil(max / p) * p; })();
    const y = v => pad.top + innerH - (v / niceMax) * innerH;
    const labelEvery = Math.ceil(data.length / 7);
    const total = data.reduce((s, d) => s + d.value, 0);

    return (
        <div className="an-chart" onMouseLeave={() => setHover(null)}>
            <svg viewBox={`0 0 ${W} ${H}`} role="img" aria-label={ariaLabel} preserveAspectRatio="none" style={{ height }}>
                {[0, 0.5, 1].map(t => (
                    <g key={t}>
                        <line x1={pad.left} x2={W - pad.right} y1={y(niceMax * t)} y2={y(niceMax * t)} className="an-chart-grid" />
                        <text x={pad.left - 6} y={y(niceMax * t) + 3} className="an-chart-axis" textAnchor="end">{format(Math.round(niceMax * t))}</text>
                    </g>
                ))}
                {data.map((d, i) => {
                    const x = pad.left + i * step + (step - barW) / 2;
                    const h = Math.max(d.value > 0 ? 2 : 0, pad.top + innerH - y(d.value));
                    const r = Math.min(4, barW / 2, h);
                    const top = pad.top + innerH - h;
                    // rounded top corners only, anchored flat on the baseline
                    const path = h > 0 ? `M${x},${pad.top + innerH} V${top + r} Q${x},${top} ${x + r},${top} H${x + barW - r} Q${x + barW},${top} ${x + barW},${top + r} V${pad.top + innerH} Z` : "";
                    return (
                        <g key={d.label + i}>
                            {path && <path d={path} className={`an-chart-bar${hover === i ? " hover" : ""}`} />}
                            {/* bigger invisible hit area than the bar */}
                            <rect x={pad.left + i * step} y={pad.top} width={step} height={innerH} fill="transparent" tabIndex={0}
                                onMouseEnter={() => setHover(i)} onFocus={() => setHover(i)} onBlur={() => setHover(null)} aria-label={`${d.label}: ${format(d.value)}`} />
                            {i % labelEvery === 0 && <text x={pad.left + i * step + step / 2} y={H - 6} className="an-chart-axis" textAnchor="middle">{d.label}</text>}
                        </g>
                    );
                })}
                <line x1={pad.left} x2={W - pad.right} y1={pad.top + innerH} y2={pad.top + innerH} className="an-chart-base" />
            </svg>
            {hover !== null && data[hover] && (
                <div className="an-chart-tip" style={{ left: `${((pad.left + hover * step + step / 2) / W) * 100}%` }}>
                    <strong>{format(data[hover].value)}</strong>
                    <span>{data[hover].sub || data[hover].label}</span>
                </div>
            )}
            {!total && <div className="an-chart-empty">{emptyText}</div>}
        </div>
    );
}

/** Horizontal labelled bars for a breakdown (e.g. bookings by status). Labels always visible. */
export function BreakdownBars({ rows, format = v => String(v) }) {
    const max = Math.max(1, ...rows.map(r => r.value));
    return (
        <div className="an-breakdown">
            {rows.map(r => (
                <div className="an-breakdown-row" key={r.label}>
                    <span className="an-breakdown-label">{r.label}</span>
                    <span className="an-breakdown-track"><span className={`an-breakdown-fill ${r.tone || ""}`} style={{ width: `${(r.value / max) * 100}%` }} /></span>
                    <span className="an-breakdown-value">{format(r.value)}</span>
                </div>
            ))}
        </div>
    );
}
