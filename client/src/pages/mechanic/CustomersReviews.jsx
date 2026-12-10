import { useState } from "react";
import { useNavigate } from "react-router-dom";
import { PortalHeader } from "../../components/PortalLayout";
import useApiData from "../../hooks/useApiData";
import { useConfirm } from "../../context/ConfirmContext";
import { formatDate, formatMoney } from "../../lib/format";
import { Empty, Stars, useAction } from "./shared";

export function Customers() {
    const { data, loading } = useApiData("/mechanic/customers");
    const navigate = useNavigate();
    const [q, setQ] = useState("");
    const customers = ((data && data.customers) || []).filter(c => [c.name, c.phone, ...(c.vehicles || [])].join(" ").toLowerCase().includes(q.toLowerCase()));

    return (
        <>
            <PortalHeader eyebrow="Your garage" title="Customers" subtitle="Everyone you've accepted or served. Click a customer to see their full history.">
                <input className="pt-input" type="search" placeholder="Search name, phone or vehicle" value={q} onChange={e => setQ(e.target.value)} aria-label="Search customers" />
            </PortalHeader>
            {loading && !data ? <Empty icon="fa-spinner fa-spin" title="Loading…" /> : customers.length ? (
                <div className="pt-card pt-table-wrap">
                    <table className="pt-table">
                        <thead><tr><th>Customer</th><th>Phone</th><th>Vehicles</th><th>Visits</th><th>Spent</th><th>Last visit</th><th /></tr></thead>
                        <tbody>
                            {customers.map(c => (
                                <tr key={c.id} className="pt-row-link" tabIndex={0} onClick={() => navigate(`/mechanic/customers/${c.id}`)} onKeyDown={e => e.key === "Enter" && navigate(`/mechanic/customers/${c.id}`)}>
                                    <td><strong>{c.name}</strong></td>
                                    <td>{c.phone ? <a href={`tel:${c.phone.replace(/\s+/g, "")}`} onClick={e => e.stopPropagation()}>{c.phone}</a> : "—"}</td>
                                    <td>{c.vehicles.join(", ") || "—"}</td>
                                    <td>{c.visits}</td>
                                    <td>{formatMoney(c.spent)}</td>
                                    <td>{c.lastVisit ? formatDate(c.lastVisit) : <span className="muted">Upcoming</span>}</td>
                                    <td><i className="fas fa-chevron-right muted" /></td>
                                </tr>
                            ))}
                        </tbody>
                    </table>
                </div>
            ) : <Empty icon="fa-users" title={q ? "No matches" : "No customers yet"}>{q ? "Try another search." : "Customers appear here once you accept their booking."}</Empty>}
        </>
    );
}

export function Reviews() {
    const { data, loading } = useApiData("/mechanic/reviews");
    const confirm = useConfirm();
    const { run, busy } = useAction();
    const reviews = (data && data.reviews) || [];

    const reply = async r => {
        const text = await confirm({ title: r.review.reply ? "Edit your reply" : "Reply to this review", message: `"${r.review.comment || "(no comment)"}"`, input: { label: "Your reply", required: true, defaultValue: r.review.reply || "", maxLength: 1000 }, confirmText: "Post reply" });
        if (text) run(r.id, `/mechanic/reviews/${r.id}/reply`, { body: { reply: text } });
    };

    return (
        <>
            <PortalHeader eyebrow="Your garage" title="Reviews"
                subtitle={data && data.ratingCount ? `${data.ratingAvg.toFixed(1)} out of 5 from ${data.ratingCount} review${data.ratingCount === 1 ? "" : "s"}` : "Only customers with a completed job can review you, so every rating is real."} />
            {loading && !data ? <Empty icon="fa-spinner fa-spin" title="Loading…" /> : reviews.length ? (
                <div className="pt-stack">
                    {reviews.map(r => (
                        <article className="pt-card" key={r.id}>
                            <div className="pt-row between">
                                <div>
                                    <Stars value={r.rating} />
                                    <strong> {r.customerName || "Customer"}</strong>
                                    <span className="muted"> · {r.service} · {formatDate(r.review.createdAt || r.completedAt)}</span>
                                </div>
                                <button type="button" className="pt-btn sm ghost" disabled={busy === r.id} onClick={() => reply(r)}><i className="fas fa-reply" /> {r.review.reply ? "Edit reply" : "Reply"}</button>
                            </div>
                            <p>{r.review.comment || <span className="muted">No comment.</span>}</p>
                            {r.review.reply && <blockquote className="pt-reply"><strong>Your reply:</strong> {r.review.reply}</blockquote>}
                        </article>
                    ))}
                </div>
            ) : <Empty icon="fa-star" title="No reviews yet">After you complete a job, the customer can rate you here.</Empty>}
        </>
    );
}
