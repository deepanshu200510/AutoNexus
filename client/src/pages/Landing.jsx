import { useEffect, useRef, useState } from "react";
import { useNavigate } from "react-router-dom";
import usePageStyles from "../hooks/usePageStyles";
import landingCss from "../styles/pages/landing.css?inline";
import { api } from "../api/client";
import { homePathFor, useAuth } from "../context/AuthContext";
import { useToast } from "../context/ToastContext";
import heroCar from "../assets/hero-car.jpg";
import aiImage from "../assets/ai-assistant.webp";
import mechanic1 from "../assets/mechanic-1.jpg";
import mechanic2 from "../assets/mechanic-2.jpg";
import mechanic3 from "../assets/mechanic-3.jpg";
import aboutImage from "../assets/about.jpg";

const HERO_TEXT = "Drive Smarter.\nGet Help Faster.";
const NAV = [["home", "Home"], ["features", "Features"], ["services", "Services"], ["ai", "AI Assistant"], ["about", "About"], ["contact", "Contact"]];

const FEATURES = [
    ["fa-location-crosshairs", "GPS Mechanic Finder", "Instantly locate nearby mechanics based on your live location."],
    ["fa-robot", "AI Vehicle Diagnosis", "Describe the problem and receive possible causes with recommended actions."],
    ["fa-file-shield", "Digital Vehicle Locker", "Securely store RC, DL, Insurance, PUC and Service History."],
    ["fa-bell", "Expiry Alerts", "Never miss renewal dates for insurance, PUC or vehicle registration."],
    ["fa-screwdriver-wrench", "Verified Mechanics", "Every garage is checked by the AutoNexus team, and only real customers can leave reviews."],
    ["fa-triangle-exclamation", "Emergency SOS", "Request roadside assistance with one click during emergencies."]
];

const SERVICES = [
    ["fa-car-burst", "Emergency Breakdown", "Quick roadside support during unexpected vehicle failures."],
    ["fa-oil-can", "Oil Change", "Professional engine oil replacement at your location."],
    ["fa-car-battery", "Battery Replacement", "Instant battery jump start and replacement service."],
    ["fa-circle-notch", "Tyre Repair", "Puncture repair and tyre replacement anywhere."],
    ["fa-truck-pickup", "Towing Service", "Safe towing to your nearest workshop."],
    ["fa-screwdriver-wrench", "General Repair", "Certified mechanics for all repair requirements."]
];

const LOCKER = [
    ["fa-id-card", "Driving License"], ["fa-car", "Registration Certificate"], ["fa-shield-halved", "Insurance"],
    ["fa-file-circle-check", "PUC Certificate"], ["fa-folder-open", "Service Records"], ["fa-file-invoice", "Repair Bills"]
];

const MECHANIC_IMAGES = [mechanic1, mechanic2, mechanic3];
const SAMPLE_MECHANICS = [
    [mechanic1, "Verified garages"],
    [mechanic2, "Clear prices & hours"],
    [mechanic3, "Book a time that suits you"]
];

const FAQS = [
    ["How does AutoNexus find nearby mechanics?", "We use your GPS location (or a city you search for) to show mechanics around you on a live map."],
    ["Are my documents secure?", "Yes. Uploaded documents are stored on the AutoNexus server and can only be opened by your signed-in account."],
    ["Can AI solve every vehicle issue?", "AI provides guidance and troubleshooting. Serious issues will still require professional inspection."],
    ["Will I receive expiry reminders?", "Yes. Documents expiring within 30 days and reminders due within 7 days appear in your notifications, and reminders can also trigger browser notifications."]
];



function Counter({ target }) {
    const ref = useRef(null);
    const [value, setValue] = useState("0");

    useEffect(() => {
        const node = ref.current;
        if (!node) return undefined;
        let frame;
        const observer = new IntersectionObserver(entries => {
            if (!entries[0].isIntersecting) return;
            observer.disconnect();
            let count = 0;
            const step = () => {
                count += target / 150;
                if (count < target) {
                    setValue(String(Math.ceil(count)));
                    frame = requestAnimationFrame(step);
                } else {
                    setValue(target.toLocaleString("en-IN"));
                }
            };
            step();
        }, { threshold: 0.5 });
        observer.observe(node);
        return () => {
            observer.disconnect();
            cancelAnimationFrame(frame);
        };
    }, [target]);

    return <h2 className="counter" ref={ref}>{value}</h2>;
}

export default function Landing() {
    usePageStyles(landingCss);
    const navigate = useNavigate();
    const { user } = useAuth();
    const toast = useToast();

    const [loaderHidden, setLoaderHidden] = useState(false);
    const [loaderGone, setLoaderGone] = useState(false);
    const [scrolled, setScrolled] = useState(false);
    const [showTop, setShowTop] = useState(false);
    const [menuOpen, setMenuOpen] = useState(false);
    const [activeSection, setActiveSection] = useState("home");
    const [stats, setStats] = useState(null);

    // Real platform numbers (the old page showed made-up "50,000 users").
    useEffect(() => {
        let cancelled = false;
        api("/public/stats").then(data => !cancelled && setStats(data)).catch(() => {});
        return () => { cancelled = true; };
    }, []);
    const [openFaq, setOpenFaq] = useState(null);
    const [typed, setTyped] = useState("");
    const [contact, setContact] = useState({ name: "", email: "", vehicleModel: "", message: "" });
    const [sending, setSending] = useState(false);
    const heroRef = useRef(null);

    // Preloader fade-out
    useEffect(() => {
        const hide = () => {
            setLoaderHidden(true);
            setTimeout(() => setLoaderGone(true), 500);
        };
        if (document.readyState === "complete") {
            const t = setTimeout(hide, 300);
            return () => clearTimeout(t);
        }
        window.addEventListener("load", hide);
        return () => window.removeEventListener("load", hide);
    }, []);

    // Sticky navbar, scroll-to-top button, active link, parallax
    useEffect(() => {
        const onScroll = () => {
            const y = window.scrollY;
            setScrolled(y > 80);
            setShowTop(y > 400);
            if (heroRef.current) heroRef.current.style.backgroundPositionY = `${y * 0.5}px`;
            let current = "";
            document.querySelectorAll("section[id]").forEach(section => {
                if (y >= section.offsetTop - 120) current = section.id;
            });
            setActiveSection(current);
        };
        onScroll();
        window.addEventListener("scroll", onScroll, { passive: true });
        return () => window.removeEventListener("scroll", onScroll);
    }, []);

    // Reveal-on-scroll animation
    useEffect(() => {
        const observer = new IntersectionObserver(entries => {
            entries.forEach(entry => entry.isIntersecting && entry.target.classList.add("show"));
        }, { threshold: 0.2 });
        document.querySelectorAll(".feature-card,.service-card,.locker-card,.stat-card,.mechanic-card").forEach(el => observer.observe(el));
        return () => observer.disconnect();
    }, []);

    // Typing effect on the hero heading
    useEffect(() => {
        let i = 0;
        let timer;
        const type = () => {
            i += 1;
            setTyped(HERO_TEXT.slice(0, i));
            if (i < HERO_TEXT.length) timer = setTimeout(type, 35);
        };
        timer = setTimeout(type, 35);
        return () => clearTimeout(timer);
    }, []);

    const scrollTo = id => event => {
        if (event) event.preventDefault();
        const node = document.getElementById(id);
        if (node) node.scrollIntoView({ behavior: "smooth" });
        setMenuOpen(false);
    };

    // Protected destinations go through login when signed out.
    const goApp = path => () => navigate(user ? path : "/login", user ? undefined : { state: { from: path } });

    const submitContact = async event => {
        event.preventDefault();
        setSending(true);
        try {
            const data = await api("/contact-messages", { method: "POST", body: contact });
            toast(`✅ ${data.message}`);
            setContact({ name: "", email: "", vehicleModel: "", message: "" });
        } catch (err) {
            toast(err.message, true);
        } finally {
            setSending(false);
        }
    };

    const typedLines = typed.split("\n");

    return (
        <>
            {!loaderGone && (
                <div id="loader" style={{ opacity: loaderHidden ? 0 : 1 }}>
                    <div className="loader-circle" />
                    <h2>AutoNexus</h2>
                </div>
            )}

            <header>
                <nav className={`navbar${scrolled ? " scrolled" : ""}`}>
                    <div className="logo">
                        <i className="fa-solid fa-car-side" />
                        <span>AutoNexus</span>
                    </div>
                    <ul className={`nav-links${menuOpen ? " active" : ""}`}>
                        {NAV.map(([id, label]) => (
                            <li key={id}>
                                <a href={`#${id}`} className={activeSection === id ? "active" : ""} onClick={scrollTo(id)}>{label}</a>
                            </li>
                        ))}
                    </ul>
                    <div className="nav-buttons">
                        {user ? (
                            <button className="signup-btn" type="button" onClick={() => navigate(homePathFor(user))}>{user.role === "customer" ? "Dashboard" : user.role === "mechanic" ? "Garage Portal" : "Admin"}</button>
                        ) : (
                            <>
                                <button className="login-btn" type="button" onClick={() => navigate("/login")}>Login</button>
                                <button className="signup-btn" type="button" onClick={() => navigate("/signup")}>Sign Up</button>
                            </>
                        )}
                    </div>
                    <div className="menu-btn" role="button" tabIndex={0} aria-label="Toggle menu" aria-expanded={menuOpen}
                        onClick={() => setMenuOpen(open => !open)} onKeyDown={e => e.key === "Enter" && setMenuOpen(open => !open)}>
                        <i className="fas fa-bars" />
                    </div>
                </nav>
            </header>

            <section className="hero" id="home" ref={heroRef}>
                <div className="overlay" />
                <div className="hero-content">
                    <div className="hero-left">
                        <span className="hero-tag">Smart Vehicle Assistance Platform</span>
                        <h1 aria-label="Drive Smarter. Get Help Faster.">
                            {typedLines.map((line, index) => (
                                <span key={index}>{line}{index < typedLines.length - 1 && <br />}</span>
                            ))}
                        </h1>
                        <p>
                            AutoNexus connects you with nearby verified mechanics,
                            stores your important vehicle documents,
                            reminds you before expiry,
                            and provides AI-powered vehicle diagnosis.
                        </p>
                        <div className="hero-buttons">
                            <button className="primary-btn" type="button" onClick={goApp("/sos")}>Book Assistance</button>
                            <button className="secondary-btn" type="button" onClick={scrollTo("features")}>Learn More</button>
                        </div>
                        <div className="hero-features">
                            <div><i className="fa-solid fa-location-dot" /> GPS Tracking</div>
                            <div><i className="fa-solid fa-robot" /> AI Diagnosis</div>
                            <div><i className="fa-solid fa-file-shield" /> Vehicle Locker</div>
                        </div>
                    </div>
                    <div className="hero-right">
                        <img src={heroCar} alt="Car" />
                    </div>
                </div>
            </section>

            <section className="stats">
                {[[stats ? stats.garages : 0, "Verified Garages"], [stats ? stats.completedBookings : 0, "Services Completed"], [stats ? stats.cities : 0, "Cities Covered"]].map(([target, label]) => (
                    <div className="stat-card" key={label}>
                        {stats ? <Counter target={target} /> : <h2 className="counter">–</h2>}
                        <p>{label}</p>
                    </div>
                ))}
                <div className="stat-card">
                    <h2>24/7</h2>
                    <p>Emergency Support</p>
                </div>
            </section>

            <section className="features" id="features">
                <div className="section-title">
                    <span>Why Choose Us</span>
                    <h2>Everything Your Vehicle Needs</h2>
                    <p>One platform to manage documents, locate mechanics, request emergency assistance, and diagnose vehicle issues.</p>
                </div>
                <div className="feature-grid">
                    {FEATURES.map(([icon, title, text]) => (
                        <div className="feature-card" key={title}>
                            <i className={`fa-solid ${icon}`} />
                            <h3>{title}</h3>
                            <p>{text}</p>
                        </div>
                    ))}
                </div>
            </section>

            <section className="services" id="services">
                <div className="section-title">
                    <span>Our Services</span>
                    <h2>Roadside &amp; Vehicle Services</h2>
                    <p>Professional automotive services available whenever and wherever you need them.</p>
                </div>
                <div className="service-container">
                    {SERVICES.map(([icon, title, text]) => (
                        <div className="service-card" key={title}>
                            <i className={`fa-solid ${icon}`} />
                            <h3>{title}</h3>
                            <p>{text}</p>
                        </div>
                    ))}
                </div>
            </section>

            <section className="ai-section" id="ai">
                <div className="ai-left">
                    <img src={aiImage} alt="AI assistant" />
                </div>
                <div className="ai-right">
                    <span>AI Powered Assistant</span>
                    <h2>Diagnose Your Vehicle Before Calling a Mechanic</h2>
                    <p>
                        Describe your vehicle issue and our AI will identify possible causes, estimate severity,
                        recommend temporary fixes, and suggest whether professional assistance is required.
                    </p>
                    <ul>
                        {["Engine Diagnostics", "Battery Analysis", "Brake Problems", "Fuel System Issues", "Emergency Suggestions"].map(item => (
                            <li key={item}><i className="fas fa-check-circle" /> {item}</li>
                        ))}
                    </ul>
                    <button className="primary-btn" type="button" onClick={goApp("/assistant")}>Try AI Assistant</button>
                </div>
            </section>

            <section className="locker">
                <div className="section-title">
                    <span>Digital Locker</span>
                    <h2>Store Important Vehicle Documents Securely</h2>
                </div>
                <div className="locker-grid">
                    {LOCKER.map(([icon, title]) => (
                        <div className="locker-card" key={title}>
                            <i className={`fa-solid ${icon}`} />
                            <h3>{title}</h3>
                        </div>
                    ))}
                </div>
            </section>

            <section className="emergency">
                <div className="emergency-content">
                    <h2>Vehicle Broke Down?</h2>
                    <p>Share your live location and instantly connect with the nearest verified mechanic.</p>
                    <button className="sos-btn" type="button" onClick={goApp("/sos")}>
                        <i className="fa-solid fa-location-dot" /> Request Emergency Help
                    </button>
                </div>
            </section>

            <section className="mechanics">
                <div className="section-title">
                    <span>{stats && stats.topGarages.length ? "Top Rated Garages" : "Garages on AutoNexus"}</span>
                    <h2>Trusted Professionals Near You</h2>
                </div>
                <div className="mechanic-grid">
                    {stats && stats.topGarages.length ? stats.topGarages.map((g, i) => (
                        <div className="mechanic-card" key={g.id}>
                            <img src={MECHANIC_IMAGES[i % MECHANIC_IMAGES.length]} alt="" loading="lazy" />
                            <h3>{g.name}</h3>
                            <p>{g.rating !== null ? `★ ${g.rating.toFixed(1)} · ${g.ratingCount} review${g.ratingCount === 1 ? "" : "s"}` : "New on AutoNexus"}</p>
                            <p>{g.city || "India"}</p>
                            <button type="button" onClick={goApp("/mechanics")}>Book Now</button>
                        </div>
                    )) : SAMPLE_MECHANICS.map(([image, name]) => (
                        <div className="mechanic-card" key={name}>
                            <img src={image} alt="" loading="lazy" />
                            <h3>{name}</h3>
                            <p>Every garage is checked by our team before it's listed.</p>
                            <button type="button" onClick={goApp("/mechanics")}>Find Garages</button>
                        </div>
                    ))}
                </div>
                <div className="garage-cta">
                    <div>
                        <span>For garage owners</span>
                        <h3>Own a garage? Get bookings from drivers nearby.</h3>
                        <p>Register free, set your services, prices, hours and how many customers you take at a time. Our team verifies your documents, then you go live.</p>
                    </div>
                    <button type="button" className="primary-btn" onClick={() => navigate(user ? homePathFor(user) : "/signup?role=mechanic")}>
                        <i className="fa-solid fa-store" /> Register your garage
                    </button>
                </div>
            </section>

            <section className="about" id="about">
                <div className="about-left">
                    <img src={aboutImage} alt="About AutoNexus" loading="lazy" />
                </div>
                <div className="about-right">
                    <span>About AutoNexus</span>
                    <h2>Your Smart Vehicle Companion</h2>
                    <p>
                        AutoNexus is an intelligent vehicle management platform designed to simplify vehicle ownership.
                        From securely storing documents to finding nearby mechanics, receiving expiry reminders,
                        and AI-powered diagnostics, everything is available in one platform.
                    </p>
                    <div className="about-features">
                        {["Fast Assistance", "AI Powered", "Secure Storage", "Trusted Mechanics"].map(item => (
                            <div key={item}><i className="fa-solid fa-check" /> {item}</div>
                        ))}
                    </div>
                </div>
            </section>

            <section className="faq" id="faq">
                <div className="section-title">
                    <span>Frequently Asked Questions</span>
                    <h2>Everything You Need To Know</h2>
                </div>
                <div className="faq-container">
                    {FAQS.map(([question, answer], index) => (
                        <div className={`faq-item${openFaq === index ? " active" : ""}`} key={question}>
                            <div className="faq-question" role="button" tabIndex={0} aria-expanded={openFaq === index}
                                onClick={() => setOpenFaq(openFaq === index ? null : index)}
                                onKeyDown={e => e.key === "Enter" && setOpenFaq(openFaq === index ? null : index)}>
                                <h3>{question}</h3>
                                <i className="fas fa-plus" />
                            </div>
                            <div className="faq-answer"><p>{answer}</p></div>
                        </div>
                    ))}
                </div>
            </section>

            <section className="contact" id="contact">
                <div className="section-title">
                    <span>Contact Us</span>
                    <h2>Need Assistance?</h2>
                </div>
                <div className="contact-container">
                    <div className="contact-left">
                        <h3>Get In Touch</h3>
                        <p>Our support team is available 24/7 to help you with roadside assistance and technical support.</p>
                        <div className="contact-info">
                            <p><i className="fas fa-phone" /> +91 98765 43210</p>
                            <p><i className="fas fa-envelope" /> support@autonexus.com</p>
                            <p><i className="fas fa-location-dot" /> Chandigarh, India</p>
                        </div>
                    </div>
                    <div className="contact-right">
                        <form onSubmit={submitContact}>
                            <input type="text" placeholder="Your Name" required maxLength={80}
                                value={contact.name} onChange={e => setContact({ ...contact, name: e.target.value })} />
                            <input type="email" placeholder="Email Address" required
                                value={contact.email} onChange={e => setContact({ ...contact, email: e.target.value })} />
                            <input type="text" placeholder="Vehicle Model" maxLength={80}
                                value={contact.vehicleModel} onChange={e => setContact({ ...contact, vehicleModel: e.target.value })} />
                            <textarea rows="6" placeholder="Describe your issue" required maxLength={3000}
                                value={contact.message} onChange={e => setContact({ ...contact, message: e.target.value })} />
                            <button type="submit" className="primary-btn" disabled={sending}>
                                {sending ? "Sending..." : "Send Message"}
                            </button>
                        </form>
                    </div>
                </div>
            </section>

            <footer>
                <div className="footer-container">
                    <div className="footer-col">
                        <h2>AutoNexus</h2>
                        <p>Smart Vehicle Assistance Platform designed to make vehicle ownership safer, smarter and easier.</p>
                    </div>
                    <div className="footer-col">
                        <h3>Quick Links</h3>
                        <a href="#home" onClick={scrollTo("home")}>Home</a>
                        <a href="#features" onClick={scrollTo("features")}>Features</a>
                        <a href="#services" onClick={scrollTo("services")}>Services</a>
                        <a href="#contact" onClick={scrollTo("contact")}>Contact</a>
                    </div>
                    <div className="footer-col">
                        <h3>Services</h3>
                        {/* These were href="#" links that crashed the smooth-scroll script. */}
                        <a href="/sos" onClick={e => { e.preventDefault(); goApp("/sos")(); }}>Roadside Assistance</a>
                        <a href="/assistant" onClick={e => { e.preventDefault(); goApp("/assistant")(); }}>AI Diagnosis</a>
                        <a href="/documents" onClick={e => { e.preventDefault(); goApp("/documents")(); }}>Vehicle Locker</a>
                        <a href="/mechanics" onClick={e => { e.preventDefault(); goApp("/mechanics")(); }}>Mechanic Booking</a>
                    </div>
                    <div className="footer-col">
                        <h3>Follow Us</h3>
                        <div className="social-icons">
                            <i className="fab fa-facebook-f" aria-hidden="true" />
                            <i className="fab fa-instagram" aria-hidden="true" />
                            <i className="fab fa-linkedin-in" aria-hidden="true" />
                            <i className="fab fa-x-twitter" aria-hidden="true" />
                        </div>
                    </div>
                </div>
                <div className="copyright">© {new Date().getFullYear()} AutoNexus. All Rights Reserved.</div>
            </footer>

            <button id="topBtn" type="button" aria-label="Back to top" style={{ display: showTop ? "block" : "none" }}
                onClick={() => window.scrollTo({ top: 0, behavior: "smooth" })}>
                <i className="fas fa-arrow-up" />
            </button>
        </>
    );
}
