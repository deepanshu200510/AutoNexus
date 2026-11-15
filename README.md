# AutoNexus v3: React + Node + Express + MongoDB + Multer

A vehicle-assistance platform with three kinds of accounts:

- **Drivers (customers)** manage vehicles (with per-vehicle service history), documents and reminders, book real garages, see all their bookings with receipts and "Book again", set a next-service reminder after each job, and raise SOS alerts.
- **Garages & mechanics** register as a garage (customers visit), an **individual mechanic who comes to the customer** (no shop needed), or both. While their registration is reviewed they can already set up services, hours and days off. Once approved they handle requests (with a map of where the customer is), their schedule and a **month calendar**, the jobs map, SOS calls, earnings, customers (with a full history per customer) and reviews. They can go online/offline with one click, take days off, or block a few hours.
- **Admins** run a control centre: live overview with charts, activity feed and a map of every provider, plus applications, garages & mechanics, all bookings, an SOS monitor, review moderation, users, a contact-form inbox, announcements and their own account settings, with CSV export.

```
AutoNexus/
├── client/                    React app (Vite)
│   └── src/
│       ├── pages/             customer pages (Dashboard, Mechanics, MyBookings, Receipt, Profile, Sos, ...)
│       │   │                  + AccountSettings (shared by admin & mechanic)
│       │   ├── mechanic/      garage portal (Overview, Requests, Schedule, Calendar, Jobs map, SOS,
│       │   │                  Services, Hours & status, Earnings, Customers + detail, Reviews, profile)
│       │   └── admin/         admin panel (Overview, Applications, Garages, Bookings, SOS, Reviews,
│       │                      Users, Messages, Announcements)
│       ├── components/        Sidebar, PortalLayout, Modal, ...
│       ├── context/           Auth (JWT + roles), Theme, Toasts, Confirm dialogs, Notifications
│       └── styles/            original page CSS + portal.css + shared.css + theme.css
└── server/                    Express API
    ├── scripts/               createAdmin.js, seedDemo.js
    └── src/
        ├── models/            User, Garage, Booking, SosEvent, Notification, ...
        ├── controllers/       auth, garage (mechanic side), mechanic (customer side),
        │                      booking, sos, admin, public, ...
        ├── routes/index.js    every endpoint, grouped by role
        ├── middleware/        auth + requireRole, Multer uploads, errors, rate limits
        └── utils/             schedule (hours/slots/capacity), mailer, emailCheck,
                               notify, jobs (expiry sweep), health, assistant
```

## 1. What you need

- **Node.js 18.17+** (`node -v`)
- **MongoDB**: local Community Server on `mongodb://127.0.0.1:27017`, or a free **MongoDB Atlas** cluster

## 2. Setup (one time)

```bash
cd AutoNexus
npm run install:all                 # installs root, server and client packages
cp server/.env.example server/.env  # Windows: copy server\.env.example server\.env
```

Open `server/.env` and set `MONGODB_URI` and `JWT_SECRET`. Everything else is optional. Gmail (`GMAIL_USER` + `GMAIL_APP_PASSWORD`) is only used for booking and SOS update emails; without it, they're printed in the server console.

### Create the admin account
```bash
npm run create-admin -- admin@yourmail.com "StrongPass123" "Your Name"
```

### (Optional) Demo garages
```bash
npm run seed:demo                      # 6 garages + 2 doorstep mechanics around Chandigarh
npm run seed:demo -- 28.6139 77.2090   # ...or around any lat/lng (here: Delhi)
```
They sign in as `demo.garage1@autonexus.app` … `demo.garage8@autonexus.app` with password `Demo@1234`. Numbers 1–5 are garages, 6 is a garage that also comes to you, and 7–8 are individual mechanics who only come to the customer.

## 3. Run it

```bash
npm run dev
```
- App: <http://localhost:5173>
- API health check: <http://localhost:5000/api/health>

**Production / single server:** `npm run build`, then `npm start`. Express serves the API and the built React app on port 5000. Restart the server after every build.

## 4. How it works

### Accounts and security
- Passwords are hashed with **bcrypt**. Logins return a **JWT** carrying the role (`customer`, `mechanic`, `admin`); `requireRole` guards every route group.
- Sign up with email + password and you're **signed in straight away** (no email code).
- **Signup email check:** format, common typos ("gmial.com" → did you mean gmail.com?), a block-list of throwaway domains, a live **DNS MX lookup** to confirm the domain can receive mail, and a duplicate check while you type.
- Changing your email (My Profile) asks for your current password. Blocking a user signs them out everywhere (token version bump). Auth routes are rate-limited.

### Garage / mechanic onboarding
1. Sign up and choose **"I run a garage"** (or use *Register your garage* on the home page).
2. **How do you work?** Pick *I have a garage / workshop*, *I go to the customer*, or both. Doorstep mechanics set how far they travel (km) and a visit fee. Everyone picks the vehicle types they work on and their experience.
3. Fill in the details, drop a pin (a garage's exact spot, or an individual's base area, which customers only see roughly), add services, and upload photos and proof documents (**Multer**).
4. Straight after submitting, the full portal opens with a set-up checklist: services, hours, days off and capacity can all be done while waiting. Booking pages explain that they unlock on approval.
5. The admin reviews it under **Admin → Applications** and approves it, or rejects it with a reason (the mechanic can fix and resubmit). Admins can also suspend and reactivate.

### Booking flow
```
Requested ──garage accepts──> Accepted ──start──> InProgress ──complete──> Completed ──> customer review
    │  └──garage proposes another time──> TimeProposed ──customer accepts──> Accepted
    ├──garage rejects──> Rejected
    ├──no answer in 15 min──> Expired
    └──cancel (either side, before work starts)──> Cancelled
```
- The customer chooses **Visit the garage** or **Come to me**. For doorstep jobs they pin their location on a map and add an address or landmark, and the server checks it's inside the mechanic's travel radius. The mechanic sees the customer on a map with the distance and a Google Maps directions button, and taps **I'm on my way** (status *On the way*) before starting.
- The customer picks a free **slot** (the server computes them from hours, break, closures and **capacity**) and a timing preference:
  - **Exact time**, or
  - **Flexible ± 15, 30, 45 or 60 min** (four boxes). The garage then picks an exact start time inside that window.
- Overlapping jobs beyond the garage's capacity are refused. Each vehicle can have only one active booking.
- **Online/offline switch** in every mechanic page header. **Busy hours** (e.g. 2–4 PM) block just those slots. **Temporary closure** (with a reopen date) auto-rejects requests in that period and reopens by itself. **Days off** block bookings on those dates. **Permanent closure** removes the garage from the map.
- Only customers with a **completed** booking can rate a garage, so ratings are real. Garages can reply to reviews. Admins can hide fake or abusive reviews, and the rating is recalculated without them.

### After the job
- The customer gets a **receipt** page (print / Save as PDF) and can **Book again** with one click.
- My Bookings offers a **next service reminder** (3 / 6 / 12 months or a date), which lands on the Reminders page.

### Profile photos (Multer)
Everyone can upload a profile photo (JPG, PNG or WEBP, max 3 MB). Multer stores it in `uploads/<userId>/`; the type is checked by MIME type **and** extension, the old photo is deleted on change, and the stored path is never sent to the browser. Photos are served from `GET /api/avatars/:userId`.

### AI assistant (Gemini + built-in backup)
```
user message → Express builds the user's context (vehicles, health, bookings, reminders, documents)
             → GEMINI_API_KEY set and under the hourly limit?  → ask Gemini (Flash-Lite first, max ~15 s in total)
                    works → Gemini's reply ("Gemini AI" tag)
                    fails / slow / quota → built-in assistant ("Quick answer" tag)
             → reply buttons: find mechanics (real nearby garages with a Book button),
               confirm a reminder, open a page, Emergency SOS
```
- **Get a free key:** <https://aistudio.google.com> → *Get API key* → *Create API key*. Put it in `server/.env` as `GEMINI_API_KEY=...` (never in `.env.example`, never in the zip). Check it with `npm run test-ai`.
- Gemini replies in JSON (`reply` + an `intent` such as `find_mechanics` or `set_reminder`). The server carries out the intent with its **own APIs**, so the AI never touches the database, and reminders are only saved after the user taps **Confirm**.
- **Built-in assistant** (`server/src/utils/assistant.js`): understands typos and Hinglish ("gaadi start nahi ho rahi", "brake se awaaz aa rahi hai"), scores ~35 topics to pick the best match, remembers the previous topic for follow-ups ("how much will it cost?"), reads all the user's vehicles, bookings, reminders and documents, gives rough ₹ costs, parses reminders ("remind me to renew PUC in 2 weeks") and puts safety + SOS first for brake failure, smoke/fire, overheating and accidents.
- `AI_HOURLY_LIMIT` (default 30) caps Gemini calls per user per hour. `GEMINI_MODEL` forces one model (default tries `gemini-3.5-flash-lite`, then other Flash models); busy (503) or slow models are skipped automatically.

### SOS
A new SOS alerts every approved garage within `SOS_RADIUS_KM` that accepts SOS calls. The **first garage to accept** is assigned (atomic update), and the customer sees its name and phone. The customer can mark the SOS resolved or cancel it.

### Notifications
Every status change creates an in-app notification (bell icon, with a link to the right page). Important ones are also emailed when the user has email updates switched on.

## 5. API overview (all under `/api`)

| Who | Endpoints |
|---|---|
| Public | `GET /health`, `GET /public/stats`, `POST /auth/check-email`, `POST /auth/signup`, `POST /auth/login`, `POST /contact-messages`, `GET /avatars/:userId` |
| Any signed-in user | `GET/PUT /auth/me`, `PUT /auth/me/password`, `PATCH /auth/me/settings`, `PATCH /auth/me/email`, `POST/DELETE /auth/me/avatar`, `GET /notifications`, `PATCH /notifications/...` |
| Customer | `/dashboard`, `/vehicles`, `/documents`, `/reminders`, `GET /garages/nearby?lat&lng&radiusKm&mode=workshop|doorstep&vehicleType=car|bike|commercial`, `GET /garages/:id`, `GET /garages/:id/availability?date&serviceId`, `/mechanics/favorites`, `GET /geocode`, `GET/POST /bookings`, `PATCH /bookings/:id/time`, `POST /bookings/:id/proposal`, `/cancel`, `/review`, `/reminder`, `/reminder/skip`, `DELETE /bookings/:id`, `/sos` (+ `/cancel`, `/resolve`), `/contacts`, `GET/POST/DELETE /assistant/messages` (POST takes `text`, `tzOffset`, optional `lat`/`lng`) |
| Mechanic (set-up, works while pending) | `GET/POST/PUT /mechanic/garage`, `/mechanic/services`, `PUT /mechanic/hours`, `PUT /mechanic/holidays`, `PUT /mechanic/blocked`, `PATCH /mechanic/settings`, `PATCH /mechanic/availability` (`untilReopened` = offline), `GET /mechanic/dashboard`, `GET /mechanic/earnings?days=` |
| Mechanic (approved) | `GET /mechanic/bookings?scope=requests|upcoming|active|history`, `POST /mechanic/bookings/:id/accept·reject·propose·onway·start·complete·cancel`, `GET /mechanic/calendar?month=`, `GET /mechanic/customers`, `GET /mechanic/customers/:id`, `GET /mechanic/reviews`, `POST /mechanic/reviews/:id/reply`, `GET /mechanic/sos`, `POST /mechanic/sos/:id/accept·decline·resolve` |
| Admin | `GET /admin/stats?days=` (KPIs, daily series, status breakdown, map points, activity feed), `GET /admin/garages?status&q`, `GET /admin/garages/:id`, `POST /admin/garages/:id/approve·reject·suspend·reactivate`, `GET /admin/bookings?status&mode&q&from&to`, `POST /admin/bookings/:id/cancel`, `GET /admin/sos?status=`, `POST /admin/sos/:id/resolve`, `GET /admin/reviews?filter&q`, `POST /admin/reviews/:id/hide·unhide`, `GET /admin/users?role&q&status`, `GET /admin/users/:id`, `POST /admin/users/:id/block·unblock`, `POST /admin/announce`, `GET /admin/messages?filter&q`, `PATCH/DELETE /admin/messages/:id` |

## 6. Good to know
- Map tiles and city search use **OpenStreetMap** (Leaflet + Nominatim), so they need internet access.
- Garage hours are stored in India time (`BUSINESS_UTC_OFFSET_MINUTES=330`). Change it if you deploy elsewhere.
- The AI assistant uses **Google Gemini** when `GEMINI_API_KEY` is set, and the built-in assistant otherwise (see "AI assistant" above).

See **CHANGES.md** for the full list of changes.
