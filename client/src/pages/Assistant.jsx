import { Fragment, useEffect, useRef, useState } from "react";
import { useNavigate } from "react-router-dom";
import usePageStyles from "../hooks/usePageStyles";
import assistantCss from "../styles/pages/assistant.css?inline";
import useApiData from "../hooks/useApiData";
import { NotificationBell, ProfileShortcut } from "../components/TopbarActions";
import { api, emitDataChanged, tzOffset } from "../api/client";
import { useToast } from "../context/ToastContext";
import { useConfirm } from "../context/ConfirmContext";
import { formatClock, getActiveVehicle } from "../lib/format";
import { getUserLocation } from "../lib/location";
import { BookingModal } from "./Mechanics";

// Location for "mechanics near me" answers: use the saved position, never block the chat for long.
function quickLocation() {
    return Promise.race([
        getUserLocation().then(({ lat, lng }) => ({ lat, lng })).catch(() => null),
        new Promise(resolve => setTimeout(() => resolve(null), 2500))
    ]);
}

const SUGGESTIONS = [
    ["fa-wrench", "Next service", "When is my next vehicle service due?"],
    ["fa-shield-halved", "Insurance status", "Is my insurance about to expire?"],
    ["fa-heart-pulse", "Vehicle health", "What's my vehicle health score?"],
    ["fa-car", "Car won't start", "What should I check if my car is not starting?"],
    ["fa-gas-pump", "Improve mileage", "How can I improve my car mileage?"],
    ["fa-screwdriver-wrench", "Find mechanic", "Find a mechanic for me"]
];

const TOOLS = [
    ["diagnose", "fa-stethoscope", "Diagnose a Problem", "Describe symptoms", "My car has a problem. Help me diagnose it."],
    ["maintenance", "fa-list-check", "Maintenance Plan", "Build a service checklist", "Create a maintenance plan for my vehicle."],
    ["cost", "fa-indian-rupee-sign", "Estimate Cost", "Get a rough repair estimate", "Give me a rough estimate for a vehicle repair."],
    ["mileage", "fa-gauge-high", "Mileage Tips", "Improve fuel efficiency", "Give me tips to improve my car mileage."],
    ["vehicle", "fa-heart-pulse", "Check My Vehicle", "Service, insurance & health", "Give me a summary of my vehicle — service, insurance and health."]
];

// Renders **bold** and line breaks safely (React escapes everything else).
function RichText({ text }) {
    const lines = String(text).split("\n");
    return lines.map((line, i) => (
        <Fragment key={i}>
            {line.split(/(\*\*[^*]+\*\*)/g).map((part, j) =>
                part.startsWith("**") && part.endsWith("**") ? <strong key={j}>{part.slice(2, -2)}</strong> : <Fragment key={j}>{part}</Fragment>
            )}
            {i < lines.length - 1 && <br />}
        </Fragment>
    ));
}

/** Mechanics the assistant found near the user, with Book / Details buttons. */
function MechanicCards({ cards, onBook, onOpen }) {
    return (
        <div className="an-ai-cards">
            {cards.map(g => (
                <div className="an-ai-card" key={g.id}>
                    <div className="an-ai-card-top">
                        <span className="an-ai-card-icon"><i className={`fas ${g.offersWorkshop ? "fa-screwdriver-wrench" : "fa-user-gear"}`} /></span>
                        <span className="an-ai-card-main">
                            <strong>{g.name}</strong>
                            <small>{g.distance !== undefined ? `${Number(g.distance).toFixed(1)} km` : ""}{g.rating !== null && g.rating !== undefined ? ` · ★ ${Number(g.rating).toFixed(1)}` : " · New"}{g.comesToYou ? " · Comes to you" : ""}</small>
                        </span>
                        <span className={`an-ai-open ${g.live && g.live.open ? "" : "closed"}`}>{g.live ? g.live.label : ""}</span>
                    </div>
                    <div className="an-ai-card-tags">{(g.serviceTags || []).slice(0, 3).map(t => <span key={t}>{t}</span>)}</div>
                    <div className="an-ai-card-actions">
                        <button type="button" className="primary" onClick={() => onBook(g)}><i className="fas fa-calendar-check" /> Book</button>
                        <button type="button" onClick={() => onOpen(g)}><i className="fas fa-map-location-dot" /> On map</button>
                        {g.phone && <a href={`tel:${g.phone}`}><i className="fas fa-phone" /></a>}
                    </div>
                </div>
            ))}
        </div>
    );
}

export default function Assistant() {
    usePageStyles(assistantCss);
    const toast = useToast();
    const confirm = useConfirm();
    const navigate = useNavigate();
    const { data: vehicleData } = useApiData("/vehicles", { initial: { vehicles: [] } });
    const vehicles = (vehicleData && vehicleData.vehicles) || [];
    const active = getActiveVehicle(vehicles);

    const [messages, setMessages] = useState([]);
    const [chips, setChips] = useState(null); // quick questions from the server, based on the user's data
    const [aiInfo, setAiInfo] = useState({ enabled: false });
    const [booking, setBooking] = useState(null);
    const [doneReminders, setDoneReminders] = useState({});
    const [input, setInput] = useState("");
    const [thinking, setThinking] = useState(false);
    const [listening, setListening] = useState(false);
    const listRef = useRef(null);

    useEffect(() => {
        api("/assistant/messages", { query: { tz: tzOffset() } })
            .then(data => {
                setMessages(data.messages);
                if (data.suggestions) setChips(data.suggestions);
                if (data.ai) setAiInfo(data.ai);
            })
            .catch(err => toast(err.message, true));
    }, [toast]);

    useEffect(() => {
        if (listRef.current) listRef.current.scrollTop = listRef.current.scrollHeight;
    }, [messages, thinking]);

    const send = async text => {
        const cleaned = String(text || "").trim();
        if (!cleaned || thinking) return;
        setInput("");
        // Show the user's message immediately.
        const temp = { id: `temp-${Date.now()}`, sender: "user", text: cleaned, createdAt: new Date().toISOString() };
        setMessages(list => [...list, temp]);
        setThinking(true);
        try {
            const loc = await quickLocation();
            const [data] = await Promise.all([
                api("/assistant/messages", { method: "POST", body: { text: cleaned, tzOffset: tzOffset(), ...(loc || {}) } }),
                new Promise(resolve => setTimeout(resolve, 400)) // short "typing" beat so replies don't flash in
            ]);
            setMessages(list => [...list.filter(m => m.id !== temp.id), ...data.messages]);
            if (data.suggestions) setChips(data.suggestions);
        } catch (err) {
            setMessages(list => list.filter(m => m.id !== temp.id));
            setInput(cleaned);
            toast(err.message, true);
        } finally {
            setThinking(false);
        }
    };

    const reset = async reason => {
        if (reason === "clear" && !(await confirm({ title: "Clear this conversation?", message: "All messages in this chat will be deleted.", confirmText: "Clear", danger: true }))) return;
        try {
            const data = await api("/assistant/messages", { method: "DELETE", query: { reason } });
            setMessages(data.messages);
        } catch (err) {
            toast(err.message, true);
        }
    };

    // Buttons under an AI reply
    const runAction = async (message, action, index) => {
        if (action.type === "link" || action.type === "sos") return navigate(action.to);
        if (action.type === "mechanics") return navigate(`/mechanics${action.category && action.category !== "all" ? `?category=${action.category}` : ""}`);
        if (action.type === "reminder") {
            const key = `${message.id}-${index}`;
            const vehicle = action.reminder.vehicle || (active && active.id);
            if (!vehicle) return toast("Add a vehicle on My Vehicles first, then I can save reminders for it.", true);
            try {
                const res = await api("/reminders", { method: "POST", body: { title: action.reminder.title, date: action.reminder.date, time: "09:00", category: action.reminder.category || "Other", vehicle, notify: true } });
                setDoneReminders(d => ({ ...d, [key]: true }));
                toast(res.message || "Reminder saved.");
                emitDataChanged();
            } catch (err) {
                toast(err.message, true);
            }
        }
        return undefined;
    };

    const startVoice = () => {
        const SpeechRecognition = window.SpeechRecognition || window.webkitSpeechRecognition;
        if (!SpeechRecognition) {
            toast("Voice input is not supported in this browser.", true);
            return;
        }
        const recognition = new SpeechRecognition();
        recognition.lang = "en-IN";
        recognition.interimResults = false;
        recognition.maxAlternatives = 1;
        recognition.onresult = event => setInput(event.results[0][0].transcript);
        recognition.onerror = () => toast("Unable to capture voice input.", true);
        recognition.onend = () => setListening(false);
        setListening(true);
        recognition.start();
    };

    const switchVehicle = async id => {
        try {
            await api(`/vehicles/${id}/activate`, { method: "PATCH" });
            emitDataChanged();
        } catch (err) {
            toast(err.message, true);
        }
    };

    const health = active ? active.health.overall : 0;
    const healthText = active ? `${health >= 75 ? "Good" : health >= 50 ? "Fair" : "Needs Attention"} • ${health}%` : "--";

    return (
        <main className="dashboard">
            <header className="topbar">
                <div className="welcome">
                    <span className="eyebrow">AUTONEXUS INTELLIGENCE</span>
                    <h1>AI Assistant</h1>
                    <p>Your personal vehicle assistant for maintenance, troubleshooting and service planning.</p>
                </div>
                <div className="top-right">
                    <NotificationBell />
                    <ProfileShortcut />
                </div>
            </header>

            <section className="assistant-layout">
                <section className="chat-panel">
                    <div className="chat-header">
                        <div className="assistant-identity">
                            <div className="ai-avatar">
                                <i className="fas fa-robot" />
                                <span className="online-dot" />
                            </div>
                            <div>
                                <strong>AutoNexus AI</strong>
                                <span><i className="fas fa-circle" /> {aiInfo.enabled ? "Online · powered by Gemini" : "Online · built-in assistant"}</span>
                            </div>
                        </div>
                        <div className="chat-actions">
                            <button id="clearChat" type="button" title="Clear chat" aria-label="Clear chat" onClick={() => reset("clear")}><i className="fas fa-trash-can" /></button>
                            <button id="newChat" type="button" title="New chat" aria-label="New chat" onClick={() => reset("new")}><i className="fas fa-plus" /></button>
                        </div>
                    </div>

                    <div className="chat-messages" id="chatMessages" ref={listRef} aria-live="polite">
                        {messages.map(message => {
                            const isUser = message.sender === "user";
                            const actions = (!isUser && message.actions) || [];
                            const cards = (!isUser && message.cards) || [];
                            return (
                                <div className={`message ${isUser ? "user" : "ai"}`} key={message.id}>
                                    <div className="message-avatar"><i className={`fas ${isUser ? "fa-user" : "fa-robot"}`} /></div>
                                    <div className="message-body">
                                        <div className="bubble"><RichText text={message.text} /></div>
                                        {cards.length > 0 && <MechanicCards cards={cards} onBook={g => setBooking(g)} onOpen={() => navigate("/mechanics")} />}
                                        {actions.length > 0 && (
                                            <div className="an-ai-actions">
                                                {actions.map((a, i) => {
                                                    const done = doneReminders[`${message.id}-${i}`];
                                                    return (
                                                        <button type="button" key={i} disabled={done} className={`${a.type === "sos" ? "sos" : ""}${a.type === "reminder" ? " confirm" : ""}${done ? " done" : ""}`}
                                                            onClick={() => runAction(message, a, i)}>
                                                            <i className={`fas ${done ? "fa-check" : a.icon || "fa-arrow-right"}`} /> {done ? "Reminder saved" : a.type === "mechanics" && cards.length ? "See all on Find Mechanics" : a.label}
                                                        </button>
                                                    );
                                                })}
                                            </div>
                                        )}
                                        <div className="message-time">
                                            {formatClock(new Date(message.createdAt))}
                                            {!isUser && message.source && message.id !== "welcome" && (
                                                <span className={`an-ai-src ${message.source}`} title={message.source === "ai" ? "Answered by Google Gemini" : "Answered by the built-in assistant"}>
                                                    {message.source === "ai" ? <><i className="fas fa-wand-magic-sparkles" /> Gemini AI</> : <><i className="fas fa-bolt" /> Quick answer</>}
                                                </span>
                                            )}
                                        </div>
                                    </div>
                                </div>
                            );
                        })}
                    </div>

                    <div className={`typing${thinking ? " show" : ""}`} id="typing">
                        <span /><span /><span />
                        AutoNexus AI is thinking...
                    </div>

                    <div className="suggestions" id="suggestions">
                        {(chips || SUGGESTIONS.map(([icon, label, prompt]) => ({ icon, label, prompt }))).map(c => (
                            <button key={c.label} type="button" onClick={() => send(c.prompt)} disabled={thinking}>
                                <i className={`fas ${c.icon}`} /> {c.label}
                            </button>
                        ))}
                    </div>

                    <form className="chat-input-area" id="chatForm" onSubmit={e => { e.preventDefault(); send(input); }}>
                        <button type="button" className="attach-btn" id="voiceBtn" title="Voice input" aria-label="Voice input"
                            onClick={startVoice} style={listening ? { color: "#39d6b6" } : undefined}>
                            <i className="fas fa-microphone" />
                        </button>
                        <input id="chatInput" type="text" autoComplete="off" placeholder="Ask anything, e.g. car won't start / brake se awaaz aa rahi hai" maxLength={1000}
                            value={input} onChange={e => setInput(e.target.value)} aria-label="Message" />
                        <button type="submit" className="send-btn" aria-label="Send" disabled={thinking || !input.trim()}>
                            <i className="fas fa-paper-plane" />
                        </button>
                    </form>

                    <p className="ai-disclaimer">
                        <i className="fas fa-shield-halved" /> AI suggestions are for general guidance. For serious vehicle problems, consult a qualified mechanic.
                    </p>
                </section>

                <aside className="assistant-side">
                    <div className="side-card vehicle-card">
                        <div className="side-card-header">
                            <div>
                                <span className="section-label">YOUR VEHICLE</span>
                                <h3 id="vehicleName">{active ? active.name || "Vehicle" : "No Vehicle Added"}</h3>
                            </div>
                            <i className="fas fa-car" />
                        </div>

                        {vehicles.length > 1 && (
                            <select id="assistantVehicleSelect" className="vehicle-switcher" style={{ width: "100%", marginBottom: 14 }}
                                value={active.id} onChange={e => switchVehicle(e.target.value)} aria-label="Vehicle the assistant talks about">
                                {vehicles.map(v => <option key={v.id} value={v.id}>{v.name || "Vehicle"}{v.number ? ` • ${v.number}` : ""}</option>)}
                            </select>
                        )}

                        <div className="vehicle-status">
                            <div className="vehicle-image"><i className="fas fa-car-side" /></div>
                            <div>
                                <strong id="vehicleNumber">{active ? active.number || "------" : "------"}</strong>
                                <span id="vehicleMeta">Fuel: {active ? active.fuel || "--" : "--"}</span>
                            </div>
                        </div>

                        <div className="vehicle-health">
                            <div>
                                <span>Vehicle Health</span>
                                <strong id="vehicleHealthLabel">{healthText}</strong>
                            </div>
                            <div className="health-bar"><span id="vehicleHealthBar" style={{ width: `${health}%` }} /></div>
                        </div>

                        <button className="side-link" type="button" onClick={() => navigate("/vehicles")}>
                            View vehicle <i className="fas fa-arrow-right" />
                        </button>
                    </div>

                    <div className="side-card">
                        <div className="side-card-header">
                            <div>
                                <span className="section-label">AI TOOLS</span>
                                <h3>Quick Tools</h3>
                            </div>
                            <i className="fas fa-wand-magic-sparkles" />
                        </div>
                        {TOOLS.map(([key, icon, title, sub, prompt]) => (
                            <button className="tool-row" data-tool={key} key={key} type="button" onClick={() => send(prompt)} disabled={thinking}>
                                <span className={`tool-icon ${key}`}><i className={`fas ${icon}`} /></span>
                                <span><strong>{title}</strong><small>{sub}</small></span>
                                <i className="fas fa-chevron-right" />
                            </button>
                        ))}
                    </div>
                </aside>
            </section>
            {booking && <BookingModal garage={booking} vehicles={vehicles} origin={null} onClose={() => setBooking(null)} />}
        </main>
    );
}
