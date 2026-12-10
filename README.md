# AutoNexus v3: React + Node + Express + MongoDB + Multer

A vehicle-assistance platform with three kinds of accounts:

- **Drivers (customers)** manage vehicles, documents and reminders, book real garages, and raise SOS alerts.
- **Garages (mechanics)** register, wait for approval, then manage requests, their schedule, services, hours, capacity and SOS calls.
- **Admins** approve or reject garage registrations and manage users.

```
AutoNexus/
├── client/                    React app (Vite)
│   └── src/
│       ├── pages/             customer pages (Dashboard, Mechanics, Profile, Sos, ...)
│       │   ├── mechanic/      garage portal (Overview, Requests, Schedule, SOS, Services,
│       │   │                  Hours & status, Customers, Reviews, Garage profile)
│       │   └── admin/         admin panel (Overview, Applications, Garages, Users)
│       ├── components/        Sidebar, PortalLayout, Modal, GoogleButton, OtpInput, ...
│       ├── context/           Auth (JWT + roles), Theme, Toasts, Confirm dialogs, Notifications
│       └── styles/            original page CSS + portal.css + shared.css + theme.css
└── server/                    Express API
    ├── scripts/               createAdmin.js, seedDemo.js
    └── src/
        ├── models/            User, Garage, Booking, SosEvent, AuthToken, Notification, ...
        ├── controllers/       auth, garage (mechanic side), mechanic (customer side),
        │                      booking, sos, admin, public, ...
        ├── routes/index.js    every endpoint, grouped by role
        ├── middleware/        auth + requireRole, Multer uploads, errors, rate limits
        └── utils/             schedule (hours/slots/capacity), mailer, emailCheck,
                               google, notify, jobs (expiry sweep), health, assistant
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

Open `server/.env` and set at least `MONGODB_URI` and `JWT_SECRET`. Everything else is optional:

| Setting | What happens if you leave it empty |
|---|---|
| `GOOGLE_CLIENT_ID` | The "Continue with Google" button is hidden. |
| `GMAIL_USER` + `GMAIL_APP_PASSWORD` | Verification codes and reset links are **printed in the server console** instead of emailed, so you can still test everything. |

### Google sign-in
1. Go to <https://console.cloud.google.com> → create a project.
2. **APIs & Services → OAuth consent screen**: choose External and fill in the app name and your email.
3. **Credentials → Create credentials → OAuth client ID → Web application.**
4. Under *Authorised JavaScript origins* add `http://localhost:5173` (plus your real domain later).
5. Copy the Client ID into `GOOGLE_CLIENT_ID`.

### Real emails with Gmail
1. Turn on **2-Step Verification** on the Gmail account.
2. Open <https://myaccount.google.com/apppasswords> and create an app password.
3. Put the address in `GMAIL_USER` and the 16-letter password in `GMAIL_APP_PASSWORD`.

### Create the admin account
```bash
npm run create-admin -- admin@yourmail.com "StrongPass123" "Your Name"
```

### (Optional) Demo garages
```bash
npm run seed:demo                      # 6 approved garages around Chandigarh
npm run seed:demo -- 28.6139 77.2090   # ...or around any lat/lng (here: Delhi)
```
They sign in as `demo.garage1@autonexus.app` … `demo.garage6@autonexus.app` with password `Demo@1234`.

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
- **Signup email check:** format, common typos ("gmial.com" → did you mean gmail.com?), a block-list of throwaway domains, and a live **DNS MX lookup** to confirm the domain can receive mail. A **6-digit code** is then emailed. The account only works once the code is entered, and unverified accounts are deleted automatically after 24 h.
- **Google sign-in** checks Google's ID token on the server (audience, issuer, expiry, email verified). An existing email account is linked rather than duplicated.
- **Forgot password:** emails a one-time link (valid 15 min, stored hashed). Resetting a password or blocking a user signs them out everywhere (token version bump).
- Codes expire after 10 min, allow 5 attempts, and can be resent after 60 s. Auth routes are rate-limited.

### Garage onboarding
1. Sign up and choose **"I own a garage"** (or use *Register your garage* on the home page).
2. Fill in the garage form: location pin on the map, services with prices and durations, weekly hours, capacity, and photos and documents (uploaded with **Multer**).
3. The admin reviews it under **Admin → Applications** and approves it, or rejects it with a reason (the owner can fix and resubmit).
4. Once approved, the garage appears on the customer map and the full portal unlocks. Admins can also suspend and reactivate garages.

### Booking flow
```
Requested ──garage accepts──> Accepted ──start──> InProgress ──complete──> Completed ──> customer review
    │  └──garage proposes another time──> TimeProposed ──customer accepts──> Accepted
    ├──garage rejects──> Rejected
    ├──no answer in 15 min──> Expired
    └──cancel (either side, before work starts)──> Cancelled
```
- The customer picks a free **slot** (the server computes them from hours, break, closures and **capacity**) and a timing preference:
  - **Exact time**, or
  - **Flexible ± 15–60 min** (slider). The garage then picks an exact start time inside that window.
- Overlapping jobs beyond the garage's capacity are refused. Each vehicle can have only one active booking.
- **Temporary closure** (with a reopen date) auto-rejects requests in that period and reopens by itself. **Permanent closure** removes the garage from the map.
- Only customers with a **completed** booking can rate a garage, so ratings are real. Garages can reply to reviews.

### SOS
A new SOS alerts every approved garage within `SOS_RADIUS_KM` that accepts SOS calls. The **first garage to accept** is assigned (atomic update), and the customer sees its name and phone. The customer can mark the SOS resolved or cancel it.

### Notifications
Every status change creates an in-app notification (bell icon, with a link to the right page). Important ones are also emailed when the user has email updates switched on.

## 5. API overview (all under `/api`)

| Who | Endpoints |
|---|---|
| Public | `GET /health`, `GET /public/stats`, `GET /auth/config`, `POST /auth/check-email`, `/auth/signup`, `/auth/verify-email`, `/auth/resend-code`, `/auth/login`, `/auth/google`, `/auth/forgot-password`, `/auth/reset-password`, `POST /contact-messages` |
| Any signed-in user | `GET/PUT /auth/me`, `PUT /auth/me/password`, `PATCH /auth/me/settings`, `POST /auth/me/email` + `/confirm`, `GET /notifications`, `PATCH /notifications/...` |
| Customer | `/dashboard`, `/vehicles`, `/documents`, `/reminders`, `GET /garages/nearby?lat&lng&radiusKm`, `GET /garages/:id`, `GET /garages/:id/availability?date&serviceId`, `/mechanics/favorites`, `GET /geocode`, `GET/POST /bookings`, `PATCH /bookings/:id/time`, `POST /bookings/:id/proposal`, `/cancel`, `/review`, `DELETE /bookings/:id`, `/sos` (+ `/cancel`, `/resolve`), `/contacts`, `/assistant/messages` |
| Mechanic | `GET/POST/PUT /mechanic/garage`, `/mechanic/services`, `PUT /mechanic/hours`, `PATCH /mechanic/settings`, `PATCH /mechanic/availability`, `GET /mechanic/dashboard`, `GET /mechanic/bookings?scope=`, `POST /mechanic/bookings/:id/accept·reject·propose·start·complete·cancel`, `GET /mechanic/customers`, `GET /mechanic/reviews`, `POST /mechanic/reviews/:id/reply`, `GET /mechanic/sos`, `POST /mechanic/sos/:id/accept·decline·resolve` |
| Admin | `GET /admin/stats`, `GET /admin/garages?status&q`, `GET /admin/garages/:id`, `POST /admin/garages/:id/approve·reject·suspend·reactivate`, `GET /admin/users?role&q`, `POST /admin/users/:id/block·unblock` |

## 6. Good to know
- Map tiles and city search use **OpenStreetMap** (Leaflet + Nominatim), so they need internet access.
- Garage hours are stored in India time (`BUSINESS_UTC_OFFSET_MINUTES=330`). Change it if you deploy elsewhere.
- The AI assistant is rule-based. To use a real LLM, replace `generateReply()` in `server/src/utils/assistant.js`.

See **CHANGES.md** for the full list of changes.
