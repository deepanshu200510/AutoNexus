import { useParams, Link } from "react-router-dom";
import { RequireRole } from "../components/AppLayout";
import usePageStyles from "../hooks/usePageStyles";
import useApiData from "../hooks/useApiData";
import { useAuth } from "../context/AuthContext";
import { formatTime } from "../lib/format";

// Printable receipt: always a white "paper" page, whatever the app theme. "Download" uses the
// browser's Print → Save as PDF, so no extra PDF library is needed.
const css = `
body.receipt-page { background: #eceef2 !important; color: #1d1f24 !important; font-family: 'Poppins', system-ui, sans-serif; margin: 0; min-height: 100vh; display: block !important; }
.rc-bar { max-width: 780px; margin: 0 auto; padding: 20px 16px 0; display: flex; gap: 10px; justify-content: space-between; align-items: center; flex-wrap: wrap; }
.rc-bar a, .rc-bar button { display: inline-flex; align-items: center; gap: 8px; padding: 10px 16px; border-radius: 10px; font: 600 14px 'Poppins', sans-serif; cursor: pointer; text-decoration: none; border: 1px solid #c9ccd3; background: #fff; color: #1d1f24; }
.rc-bar button.primary { background: #1d1f24; color: #fff; border-color: #1d1f24; }
.rc-paper { max-width: 780px; margin: 16px auto 40px; background: #fff; border-radius: 14px; box-shadow: 0 12px 40px rgba(20, 24, 40, .12); padding: 44px 48px; box-sizing: border-box; }
.rc-top { display: flex; justify-content: space-between; gap: 20px; align-items: flex-start; border-bottom: 2px solid #1d1f24; padding-bottom: 22px; }
.rc-brand { display: flex; gap: 12px; align-items: center; }
.rc-brand i { font-size: 30px; color: #a9863f; }
.rc-brand strong { display: block; font-size: 24px; letter-spacing: .5px; }
.rc-brand small { display: block; font-size: 11px; letter-spacing: .2em; text-transform: uppercase; color: #8a7444; }
.rc-title { text-align: right; }
.rc-title h1 { margin: 0; font-size: 26px; letter-spacing: .12em; text-transform: uppercase; }
.rc-title p { margin: 4px 0 0; color: #5b606b; font-size: 13px; }
.rc-paid { display: inline-block; margin-top: 8px; padding: 4px 12px; border-radius: 999px; background: #e3f5ee; color: #0b7a5c; font-size: 12px; font-weight: 700; letter-spacing: .08em; text-transform: uppercase; }
.rc-parties { display: grid; grid-template-columns: 1fr 1fr; gap: 24px; margin: 26px 0; }
.rc-parties h3 { margin: 0 0 6px; font-size: 11px; letter-spacing: .16em; text-transform: uppercase; color: #8a7444; }
.rc-parties p { margin: 0; font-size: 14px; line-height: 1.6; color: #2b2e35; }
.rc-parties strong { font-size: 15px; }
.rc-meta { display: grid; grid-template-columns: repeat(4, 1fr); gap: 0; border: 1px solid #e2e4e9; border-radius: 10px; overflow: hidden; margin-bottom: 26px; }
.rc-meta div { padding: 12px 14px; border-right: 1px solid #e2e4e9; }
.rc-meta div:last-child { border-right: 0; }
.rc-meta span { display: block; font-size: 10.5px; letter-spacing: .12em; text-transform: uppercase; color: #7a7f8a; }
.rc-meta strong { display: block; font-size: 13.5px; margin-top: 3px; }
.rc-table { width: 100%; border-collapse: collapse; font-size: 14px; }
.rc-table th { text-align: left; font-size: 11px; letter-spacing: .12em; text-transform: uppercase; color: #7a7f8a; padding: 10px 8px; border-bottom: 1px solid #d5d8de; }
.rc-table td { padding: 14px 8px; border-bottom: 1px solid #eceef2; vertical-align: top; }
.rc-table td small { display: block; color: #6d727c; font-size: 12.5px; margin-top: 3px; line-height: 1.5; }
.rc-table .num { text-align: right; white-space: nowrap; }
.rc-total { display: flex; justify-content: flex-end; margin-top: 16px; }
.rc-total div { min-width: 260px; }
.rc-total p { display: flex; justify-content: space-between; margin: 6px 0; font-size: 14px; color: #4a4f59; }
.rc-total p.grand { border-top: 2px solid #1d1f24; padding-top: 10px; margin-top: 10px; font-size: 19px; font-weight: 700; color: #1d1f24; }
.rc-notes { margin-top: 26px; padding: 14px 16px; border-radius: 10px; background: #f6f4ee; font-size: 13.5px; line-height: 1.6; color: #3d4049; }
.rc-notes strong { display: block; font-size: 11px; letter-spacing: .14em; text-transform: uppercase; color: #8a7444; margin-bottom: 4px; }
.rc-foot { margin-top: 30px; padding-top: 16px; border-top: 1px dashed #c9ccd3; font-size: 12px; color: #7a7f8a; line-height: 1.6; display: flex; justify-content: space-between; gap: 16px; flex-wrap: wrap; }
.rc-empty { max-width: 520px; margin: 80px auto; text-align: center; background: #fff; padding: 40px; border-radius: 14px; }
@media (max-width: 640px) {
    .rc-paper { padding: 26px 20px; border-radius: 0; margin-top: 12px; }
    .rc-top { flex-direction: column; }
    .rc-title { text-align: left; }
    .rc-parties { grid-template-columns: 1fr; }
    .rc-meta { grid-template-columns: 1fr 1fr; }
    .rc-meta div:nth-child(2) { border-right: 0; }
    .rc-meta div:nth-child(-n+2) { border-bottom: 1px solid #e2e4e9; }
}
@media print {
    @page { margin: 14mm; }
    body.receipt-page { background: #fff !important; }
    .rc-bar { display: none !important; }
    .rc-paper { box-shadow: none; margin: 0; padding: 0; max-width: none; border-radius: 0; }
}
`;

const money = v => `₹${Number(v || 0).toLocaleString("en-IN", { maximumFractionDigits: 2 })}`;
const longDate = d => (d ? new Date(d.length === 10 ? `${d}T00:00:00` : d).toLocaleDateString("en-IN", { day: "numeric", month: "long", year: "numeric" }) : "—");

function ReceiptBody() {
    usePageStyles(css, { bodyClass: "receipt-page" });
    const { id } = useParams();
    const { user } = useAuth();
    const { data, loading } = useApiData("/bookings");
    const b = data && data.bookings.find(x => x.id === id);

    if (loading && !data) return <div className="rc-empty">Loading receipt…</div>;
    if (!b || b.status !== "Completed") {
        return (
            <div className="rc-empty">
                <h2>No receipt yet</h2>
                <p>A receipt is available once the garage marks the job as completed.</p>
                <p><Link to="/bookings">Back to My Bookings</Link></p>
            </div>
        );
    }

    const number = `AN-${b.id.slice(-8).toUpperCase()}`;
    const fee = b.serviceMode === "doorstep" ? Number(b.doorstepFee || 0) : 0;
    const total = Number(b.amount || 0);
    const workPart = fee && fee <= total ? total - fee : total;

    return (
        <>
            <div className="rc-bar">
                <Link to="/bookings"><i className="fas fa-arrow-left" /> My Bookings</Link>
                <button type="button" className="primary" onClick={() => window.print()}><i className="fas fa-download" /> Download / print</button>
            </div>
            <article className="rc-paper" aria-label={`Receipt ${number}`}>
                <header className="rc-top">
                    <div className="rc-brand"><i className="fa-solid fa-car-side" /><div><strong>AutoNexus</strong><small>Service receipt</small></div></div>
                    <div className="rc-title">
                        <h1>Receipt</h1>
                        <p>No. {number}</p>
                        <p>Issued {longDate(b.completedAt || b.confirmedDate || b.date)}</p>
                        <span className="rc-paid">Job completed</span>
                    </div>
                </header>

                <section className="rc-parties">
                    <div>
                        <h3>Serviced by</h3>
                        <p><strong>{b.mechanic}</strong></p>
                        <p>{b.serviceMode === "doorstep" ? "Doorstep service" : b.area || "Workshop"}</p>
                        {b.garagePhone && <p>Phone: {b.garagePhone}</p>}
                    </div>
                    <div>
                        <h3>Billed to</h3>
                        <p><strong>{b.customerName || (user && user.name)}</strong></p>
                        {user && user.email && <p>{user.email}</p>}
                        {(b.customerPhone || (user && user.phone)) && <p>Phone: {b.customerPhone || user.phone}</p>}
                        {b.serviceMode === "doorstep" && b.serviceLocation && b.serviceLocation.address && <p>{b.serviceLocation.address}</p>}
                    </div>
                </section>

                <section className="rc-meta">
                    <div><span>Service date</span><strong>{longDate(b.confirmedDate || b.date)}</strong></div>
                    <div><span>Time</span><strong>{formatTime(b.confirmedTime || b.time)}</strong></div>
                    <div><span>Vehicle</span><strong>{b.vehicleName || "—"}</strong></div>
                    <div><span>Where</span><strong>{b.serviceMode === "doorstep" ? "At your location" : "At the garage"}</strong></div>
                </section>

                <table className="rc-table">
                    <thead><tr><th>Description</th><th className="num">Amount</th></tr></thead>
                    <tbody>
                        <tr>
                            <td>{b.service}<small>{b.finalNotes || "Labour and parts as billed by the garage."}</small></td>
                            <td className="num">{money(workPart)}</td>
                        </tr>
                        {fee > 0 && fee <= total && (
                            <tr><td>Doorstep visit fee<small>{b.distanceKm ? `${b.distanceKm} km from the mechanic's base` : "Mechanic came to you"}</small></td><td className="num">{money(fee)}</td></tr>
                        )}
                    </tbody>
                </table>

                <div className="rc-total">
                    <div>
                        {b.priceMin || b.priceMax ? <p><span>Quoted estimate</span><span>{b.priceMin && b.priceMax && b.priceMin !== b.priceMax ? `${money(b.priceMin)} – ${money(b.priceMax)}` : money(b.priceMax || b.priceMin)}</span></p> : null}
                        <p className="grand"><span>Total</span><span>{money(total)}</span></p>
                    </div>
                </div>

                {b.notes && <div className="rc-notes"><strong>Your note at booking</strong>{b.notes}</div>}

                <footer className="rc-foot">
                    <span>Payment is made directly to the garage or mechanic. This receipt records the final bill they entered on AutoNexus.</span>
                    <span>Booking ID: {b.id}</span>
                </footer>
            </article>
        </>
    );
}

export default function Receipt() {
    return <RequireRole role="customer"><ReceiptBody /></RequireRole>;
}
