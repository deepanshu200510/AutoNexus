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

export default function Assistant() {
    usePageStyles(assistantCss);
    const toast = useToast();
    const confirm = useConfirm();
    const navigate = useNavigate();
    const { data: vehicleData } = useApiData("/vehicles", { initial: { vehicles: [] } });
    const vehicles = (vehicleData && vehicleData.vehicles) || [];
    const active = getActiveVehicle(vehicles);

    const [messages, setMessages] = useState([]);
    const [input, setInput] = useState("");
    const [thinking, setThinking] = useState(false);
    const [listening, setListening] = useState(false);
    const listRef = useRef(null);

    useEffect(() => {
        api("/assistant/messages")
            .then(data => setMessages(data.messages))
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
            const [data] = await Promise.all([
                api("/assistant/messages", { method: "POST", body: { text: cleaned, tzOffset: tzOffset() } }),
                new Promise(resolve => setTimeout(resolve, 500)) // short "typing" beat so replies don't flash in
            ]);
            setMessages(list => [...list.filter(m => m.id !== temp.id), ...data.messages]);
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
                                <span><i className="fas fa-circle" /> Online</span>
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
                            return (
                                <div className={`message ${isUser ? "user" : "ai"}`} key={message.id}>
                                    <div className="message-avatar"><i className={`fas ${isUser ? "fa-user" : "fa-robot"}`} /></div>
                                    <div>
                                        <div className="bubble"><RichText text={message.text} /></div>
                                        <div className="message-time">{formatClock(new Date(message.createdAt))}</div>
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
                        {SUGGESTIONS.map(([icon, label, prompt]) => (
                            <button key={label} type="button" onClick={() => send(prompt)} disabled={thinking}>
                                <i className={`fas ${icon}`} /> {label}
                            </button>
                        ))}
                    </div>

                    <form className="chat-input-area" id="chatForm" onSubmit={e => { e.preventDefault(); send(input); }}>
                        <button type="button" className="attach-btn" id="voiceBtn" title="Voice input" aria-label="Voice input"
                            onClick={startVoice} style={listening ? { color: "#39d6b6" } : undefined}>
                            <i className="fas fa-microphone" />
                        </button>
                        <input id="chatInput" type="text" autoComplete="off" placeholder="Ask anything about your vehicle..." maxLength={1000}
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
        </main>
    );
}
