# AutoNexus 🚗

**A full-stack vehicle assistance platform that connects drivers with nearby garages and doorstep mechanics.** Book a service in a free slot, raise an SOS when you break down, keep your vehicle documents and reminders in one place, and ask an AI assistant what that strange noise is.

Three kinds of users share one app: **drivers**, **garages / mechanics**, and **admins**.

![React](https://img.shields.io/badge/React-18-61DAFB?logo=react&logoColor=black)
![Vite](https://img.shields.io/badge/Vite-5-646CFF?logo=vite&logoColor=white)
![Node.js](https://img.shields.io/badge/Node.js-18+-339933?logo=node.js&logoColor=white)
![Express](https://img.shields.io/badge/Express-4-000000?logo=express&logoColor=white)
![MongoDB](https://img.shields.io/badge/MongoDB-Mongoose_8-47A248?logo=mongodb&logoColor=white)
![Leaflet](https://img.shields.io/badge/Maps-Leaflet_+_OSM-199900?logo=leaflet&logoColor=white)
![Gemini](https://img.shields.io/badge/AI-Google_Gemini-8E75B2?logo=googlegemini&logoColor=white)
![JWT](https://img.shields.io/badge/Auth-JWT-000000?logo=jsonwebtokens&logoColor=white)

![AutoNexus landing page](docs/screenshots/landing.png)

---

## 📸 Screenshots

### For drivers

| Dashboard | Find Mechanics |
|---|---|
| ![Customer dashboard](docs/screenshots/customer-dashboard.png) | ![Find mechanics on a map](docs/screenshots/find-mechanics.png) |
| **AI Assistant** | **Emergency SOS** |
| ![AI assistant](docs/screenshots/ai-assistant.png) | ![Emergency SOS](docs/screenshots/emergency-sos.png) |
| **My Vehicles** | **My Bookings** |
| ![My vehicles](docs/screenshots/my-vehicles.png) | ![My bookings](docs/screenshots/my-bookings.png) |
| **Reminders** | **Sign in** |
| ![Reminders](docs/screenshots/reminders.png) | ![Login](docs/screenshots/login.png) |

### For garages & mechanics

| Overview | Jobs map |
|---|---|
| ![Mechanic overview](docs/screenshots/mechanic-overview.png) | ![Jobs map](docs/screenshots/mechanic-jobs-map.png) |
| **Calendar** | **Hours & status** |
| ![Mechanic calendar](docs/screenshots/mechanic-calendar.png) | ![Hours and status](docs/screenshots/mechanic-hours.png) |

---

## ✨ Features

### 🧑 Drivers
- **Find real garages nearby** on a live map, filtered by service, vehicle type, distance and "open now".
- **Book in a free slot.** Pick an exact time or a flexible ±15–60 min window. Choose *Visit the garage* or *Come to me* (doorstep service).
- **Track every booking**: accept a new time the garage proposes, cancel, review, view a printable receipt, or *Book again* in one click.
- **Emergency SOS** alerts every approved garage within 15 km. The first one to accept is assigned, and you see their name and phone.
- **My Vehicles**: multiple vehicles, service history, insurance dates and a health score.
- **Documents & Reminders**: upload RC, insurance and PUC with expiry tracking, and set service or renewal reminders with browser notifications.
- **AI Assistant** powered by Google Gemini, with a built-in fallback that understands Hinglish ("gaadi start nahi ho rahi").

### 🔧 Garages & mechanics
- Register as a **garage**, a **doorstep mechanic**, or both. Set up services, hours and days off while the application is reviewed.
- Handle requests with a **15-minute response window**: accept, reject, or propose another time.
- **Schedule, month calendar and jobs map**, with the customer's location and a Google Maps directions link for doorstep jobs.
- **Capacity control**: set how many vehicles you take at once, and overlapping bookings beyond that are blocked automatically.
- **Online/offline toggle, busy hours, days off, temporary or permanent closure.**
- Earnings, customer history and replies to reviews.

### 🛡️ Admins
- Live control centre with charts, an activity feed and a map of every provider.
- Approve, reject, suspend or reactivate garages after checking their uploaded proof documents.
- Monitor all bookings and SOS calls, moderate reviews, block users, read the contact inbox, send announcements, and export to CSV.

---

## 🏗️ Architecture

```mermaid
flowchart LR
    subgraph Client["React + Vite (SPA)"]
        UI[Pages: Driver · Mechanic · Admin]
        API[api/client.js<br/>fetch + JWT]
    end

    subgraph Server["Node.js + Express API"]
        MW[Middleware<br/>auth · requireRole · rate limit · Multer]
        CTRL[Controllers]
        UTIL[Utils<br/>schedule · bookingFlow · notify · assistant]
        JOBS[Background job<br/>expire stale requests every 60s]
    end

    DB[(MongoDB<br/>Mongoose)]
    FS[(Local uploads<br/>per-user folders)]
    GEM[Google Gemini API]
    OSM[OpenStreetMap<br/>Nominatim + tiles]
    MAIL[Gmail SMTP<br/>Nodemailer]

    UI --> API -->|REST /api| MW --> CTRL --> UTIL
    CTRL --> DB
    JOBS --> DB
    MW --> FS
    UTIL --> GEM
    CTRL --> OSM
    UTIL --> MAIL
```

**Request flow:** every request passes `requireAuth` (verifies the JWT and checks the account isn't blocked) and then `requireRole("customer" | "mechanic" | "admin")`, so a customer gets a `403` even if they guess an admin URL. Errors from every handler end up in one central error handler that returns clean JSON.

---

## 🧰 Tech stack

| Layer | Tools |
|---|---|
| Frontend | React 18, React Router 6, Vite 5, Leaflet, Font Awesome |
| Backend | Node.js 18+, Express 4, Mongoose 8 |
| Database | MongoDB (local or Atlas) |
| Auth & security | JWT, bcrypt, role-based access, token revocation, rate limiting |
| Files | Multer (MIME **and** extension checks, served only through authenticated routes) |
| AI | Google Gemini (Flash models with automatic fallback) + built-in rule-based assistant |
| Maps & geocoding | OpenStreetMap tiles, Nominatim (proxied through the server) |
| Email | Nodemailer + Gmail app password (optional) |

---

## 🚀 Getting started

### Prerequisites
- **Node.js 18.17+** (`node -v`)
- **MongoDB**: a local Community Server or a free MongoDB Atlas cluster

### 1. Install
```bash
git clone https://github.com/deepanshu200510/AutoNexus.git
cd AutoNexus
npm run install:all                 # installs root, server and client packages
cp server/.env.example server/.env  # Windows: copy server\.env.example server\.env
```

Open `server/.env` and set **`MONGODB_URI`** and **`JWT_SECRET`**. Everything else is optional:

| Variable | What it's for |
|---|---|
| `GEMINI_API_KEY` | AI assistant. Get a free key at [aistudio.google.com](https://aistudio.google.com). Without it, the built-in assistant answers. |
| `GMAIL_USER`, `GMAIL_APP_PASSWORD` | Booking and SOS emails. Without them, emails are printed in the server console. |
| `REQUEST_TIMEOUT_MINUTES` | How long a garage has to answer a request (default 15). |
| `SOS_RADIUS_KM` | How far an SOS alert reaches (default 15). |

### 2. Create an admin and demo data
```bash
npm run create-admin -- admin@yourmail.com "StrongPass123" "Your Name"
npm run seed:demo                      # 8 demo garages around Chandigarh
npm run seed:demo -- 28.6139 77.2090   # ...or around any lat/lng (here: Delhi)
```
Demo garages sign in as `demo.garage1@autonexus.app` … `demo.garage8@autonexus.app` with password `Demo@1234`.

### 3. Run
```bash
npm run dev
```
- App: http://localhost:5173
- API health check: http://localhost:5000/api/health

**Production / single server:** `npm run build`, then `npm start`. Express serves both the API and the built React app on port 5000.

---

## 🔍 How it works

### Booking lifecycle
```
Requested ──garage accepts──> Accepted ──(doorstep) on the way──> OnTheWay ──start──> InProgress ──complete──> Completed ──> review
    │  └──garage proposes another time──> TimeProposed ──customer accepts──> Accepted
    ├──garage rejects──────────> Rejected
    ├──no answer in 15 min─────> Expired
    └──cancel (before work starts)──> Cancelled
```
- Free slots are computed on the server from working hours, breaks, days off, busy hours and the garage's **capacity**.
- Each vehicle can have only **one active booking** at a time.
- Bookings store a snapshot of the garage name, price and vehicle, plus a **timeline** of every status change, so history stays readable even if a garage edits its profile later.
- Only customers with a **completed** booking can review, so ratings are real. Admin-hidden reviews are left out of the average.

### Emergency SOS
A new SOS alerts every approved garage within `SOS_RADIUS_KM` that accepts SOS calls. The **first garage to accept is assigned** through an atomic database update, so two garages can't both claim it.

### AI assistant
```
message → server builds context (your vehicles, health, bookings, reminders, documents)
        → Gemini key set and under the hourly limit?  → ask Gemini (≈15 s budget across models)
               ✓ reply tagged "Gemini AI"
               ✗ slow / quota / error → built-in assistant, tagged "Quick answer"
        → action buttons: nearby garages with Book, confirm a reminder, open a page, SOS
```
Gemini returns JSON (`reply` + `intent`), and the **server** carries out the intent through its own APIs. The AI never touches the database directly, and reminders are only saved after the user taps **Confirm**.

### Security highlights
- Passwords hashed with **bcrypt**; JWTs carry the user's role and a **token version**, so blocking a user or changing a password signs them out everywhere.
- **Mass-assignment protection**: controllers only copy allow-listed fields from the request body.
- Uploads are checked by MIME type **and** extension, stored in per-user folders, guarded against path traversal, and **never served as public static files**.
- Auth, email-check and contact-form routes are **rate limited**. The server refuses to start in production without `JWT_SECRET`.

---

## 📁 Project structure

```
AutoNexus/
├── client/                 React app (Vite)
│   └── src/
│       ├── pages/          driver pages · mechanic/ portal · admin/ panel
│       ├── components/     layouts, maps, modals, forms
│       ├── context/        auth, theme, toasts, confirm dialogs, notifications
│       ├── hooks/          useApiData, useReminderAlerts, ...
│       ├── api/client.js   fetch wrapper (JWT, errors, uploads)
│       └── styles/
└── server/                 Express API
    ├── scripts/            createAdmin, seedDemo, testGemini
    └── src/
        ├── routes/         every endpoint, grouped by role
        ├── middleware/     auth + roles, Multer, rate limit, errors
        ├── controllers/    auth, bookings, garages, SOS, admin, assistant, ...
        ├── models/         User, Garage, Booking, SosEvent, Vehicle, ...
        └── utils/          scheduling, booking flow, notifications, AI, mailer
```

---

## 📡 API overview

All routes live under `/api`. **118 endpoints** in total, grouped by role.

| Who | Main endpoints |
|---|---|
| Public | `POST /auth/signup`, `POST /auth/login`, `POST /auth/check-email`, `GET /public/stats`, `POST /contact-messages` |
| Any signed-in user | `GET/PUT /auth/me`, password, email & avatar, `GET /notifications`, `GET /geocode` |
| Driver | `/vehicles`, `/documents`, `/reminders`, `GET /garages/nearby`, `GET /garages/:id/availability`, `/bookings` (+ time, proposal, cancel, review), `/sos`, `/contacts`, `/assistant/messages` |
| Mechanic | `/mechanic/garage`, `/services`, `/hours`, `/holidays`, `/blocked`, `/availability`, `/bookings/:id/accept·reject·propose·onway·start·complete`, `/calendar`, `/customers`, `/reviews`, `/sos/:id/accept`, `/earnings` |
| Admin | `/admin/stats`, `/admin/garages/:id/approve·reject·suspend`, `/admin/bookings`, `/admin/sos`, `/admin/reviews/:id/hide`, `/admin/users/:id/block`, `/admin/announce`, `/admin/messages` |

The full list is in [`server/src/routes/index.js`](server/src/routes/index.js).

---

## 🧭 Known limitations & roadmap

AutoNexus currently runs as a single-server app. Here's what's next:

- [ ] **Concurrency:** wrap slot checks and booking saves in MongoDB transactions, so two simultaneous requests can't double-book a slot.
- [ ] **Real-time updates:** replace polling with Socket.IO for SOS alerts and new booking requests.
- [ ] **Service layer:** move business logic out of the larger controllers so it can be tested and reused.
- [ ] **Tests:** Jest + Supertest for scheduling, the booking state machine and role guards.
- [ ] **Scale-out:** Redis for rate limits, cloud storage (S3 / Cloudinary) for uploads, a job queue for background tasks.
- [ ] **Geo queries:** a GeoJSON `2dsphere` index with `$near` for nearby-garage search.
- [ ] **Deployment** with a live demo link.
- [ ] Password reset, online payments and live mechanic tracking.

See [CHANGES.md](CHANGES.md) for the full change log.

---

## 📝 Notes
- Maps and city search use **OpenStreetMap**, so they need internet access.
- Garage hours are stored in India time (`BUSINESS_UTC_OFFSET_MINUTES=330`). Change it if you deploy elsewhere.
- AI suggestions are general guidance. For serious vehicle problems, consult a qualified mechanic.
