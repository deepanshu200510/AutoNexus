/**
 * Downloads rows as a CSV file that opens in Excel / Google Sheets.
 * columns: [[header, row => value], ...]
 */
export function downloadCsv(filename, columns, rows) {
    const escape = v => {
        const s = v === null || v === undefined ? "" : String(v);
        return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
    };
    const lines = [columns.map(([h]) => escape(h)).join(","), ...rows.map(r => columns.map(([, get]) => escape(get(r))).join(","))];
    // BOM so Excel reads ₹ and other characters correctly
    const blob = new Blob(["﻿" + lines.join("\r\n")], { type: "text/csv;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
}
