# AutoNexus: change log

## v3.6: AI assistant (Gemini + improved built-in assistant)

### How it works
- **Gemini when available, built-in assistant always as backup.** With `GEMINI_API_KEY` in `server/.env`, replies come from Google Gemini. If there's no key, no internet, a wrong key, the free quota is used up, Gemini takes longer than 12 s, or the user passes the hourly limit (`AI_HOURLY_LIMIT`, default 30), the built-in assistant answers instantly. Users always get an answer.
- Each reply shows a small tag: **Gemini AI** or **Quick answer**. The chat header says whether Gemini is on.
- Gemini gets a short profile of the user (vehicles, health, service and insurance dates, bookings, reminders, expiring documents) and the last 10 messages, so it answers about *their* vehicle and remembers the conversation. It answers in JSON with an intent; the server carries the intent out with its own APIs.
- `npm run test-ai` checks your key and explains any error. If a model isn't available **or is overloaded** (Google's "503 high demand"), the next Flash model is tried automatically before falling back to the built-in assistant.
- **Faster replies:** Flash-Lite (fastest) is tried first, "thinking" is kept short on every model (`thinkingLevel` minimal/low, or `thinkingBudget: 0` on 2.5), each try gets up to 9 s and all tries together max 15 s (`GEMINI_TIMEOUT_MS`). A slow model counts like a busy one: the next model is tried, then the built-in assistant answers.
- `npm run test-ai` now shows every model it tried and how long each took (it waits longer than the app does).
- Fixed: `npm run test-ai` could end with a Node "Assertion failed … async.c" message on Windows.
- Multer upgraded to 2.x (the 1.x line is deprecated with known vulnerabilities; same API, no code changes needed).

### Built-in assistant, much smarter
- Understands **typos** (battry, insurence, mechnic) and **Hinglish** (gaadi start nahi ho rahi, brake se awaaz aa rahi hai, AC thanda nahi kar raha, petrol jaldi khatam hota hai, insurance kab expire).
- **Picks the best topic** by scoring about 35 topics instead of grabbing the first keyword. New topics: brake failure, fire/smoke, accident/towing, overheating, electrical (lights, horn, fuse), engine oil, EV care, monsoon driving, bookings, reminders, documents, my vehicles, set a reminder.
- **Remembers the last topic:** "how much will it cost?" after a battery question gives the battery cost; "what about the tyres?" after a service question reads your tyre dates.
- **Knows all your data:** every vehicle (ask by name: "my Activa"), upcoming bookings, reminders, documents expiring soon, battery/tyre age.
- **Rough ₹ costs** for battery, tyres, puncture, brake pads, service, AC, clutch and alignment (car vs two-wheeler), clearly marked as rough.
- **Safety first:** brake failure, smoke/fire, overheating and accidents start with safety steps and an **Open Emergency SOS** button.
- Unknown questions get **"Did you mean…"** suggestions instead of a dead end.

### In the chat
- **Mechanic cards:** when a reply suggests a mechanic, the chat shows up to 3 real nearby garages for that problem (battery, tyres, AC…) with distance, rating, open/closed, **Book** (opens the normal booking form), On map and Call.
- **Reminders with confirmation:** "remind me to renew PUC in 2 weeks / on 5 Dec / next month" shows the reminder and a **Confirm** button; nothing is saved until you tap it.
- **Buttons** to open My Bookings, Documents, Reminders, Find Mechanics (pre-filtered by category) or SOS.
- **Quick-question chips** based on your data ("Insurance: 9d left", "Service overdue", "Documents expiring"…).
- Find Mechanics accepts `?category=battery` etc. (used by the chat buttons).

## v3.5: header fix, mechanic calendar, admin inbox, customer page upgrades

### Admin & mechanic header (top-right corner)
- The bell and theme buttons are now **fixed 44 px circles on every page**. They used to get squashed into thin ovals on pages that also had a search box or Export button.
- Search boxes and **Export CSV** moved out of the header into the filter row under the title (Garages, Users, Bookings, Reviews). Other page buttons (Refresh, Add service, etc.) sit in a toolbar row under the title, so the header looks the same everywhere.
- New **profile avatar with a menu**: name, email, role, Account settings, Garage profile (mechanics), light/dark mode, Log out.
- The name at the bottom of the sidebar opens Account settings.
- Pop-up messages now appear **below the header** (above the bottom bar on phones), so they don't cover the bell.
- **Phones:** the bottom bar shows 4 main pages plus **More**, which opens a sheet with the rest and Logout (badges add up on More). It used to squeeze 9–11 items into a sideways scroll.

### Mechanics
- **Calendar** page: month grid (Monday first) with every job colour-coded by status, days off, weekly closed days and busy hours. Click a day to see its jobs, take the day off or work it, or block a few hours. Shows month stats (upcoming, waiting, done and earned, days off). On phones the days show coloured dots.
- **Block a few hours** (new *Busy hours* card in Hours & status, and from the calendar): e.g. 2–4 PM for buying parts. Those slots disappear for customers, bookings in them are refused, and new requests that can only fit inside the busy time are declined automatically.
- **Customer detail page** (click a customer): visits, total spent, average per visit, their average rating, vehicles with visit counts, contact details, next job, and the full service history (expand any booking for notes, work done, review and timeline).
- **Account settings** page: profile photo, name, phone, city, sign-in email, password, email updates, theme.

### Admin
- **Settings** page (also in the profile menu): profile photo, name, phone, city, sign-in email, password, preferences.
- **Messages** inbox for the home-page Contact form: unread badge in the menu, Inbox / Unread / Archived, search, reply by email (marks it replied), mark unread, archive and delete.

### Customers
- **Profile menu on every customer page:** the top-right icon is now your photo (or initials). It opens a menu with your name and email, My Profile, My Bookings, a Light/Dark mode switch and Log out. It's the same on all pages (the Dashboard's separate theme button and the duplicate top search bars on Vehicles, Documents and Reminders were removed; each page keeps its own search box). On phones the menu opens full-width under the button. The sidebar Logout stays as a backup.
- Sidebar: **Find Mechanics** (renamed) and a new **My Bookings** page.
- **My Bookings**: upcoming bookings first, stats (active, completed, total spent, to review), search and filters, **Book again** (opens the booking form with the same garage, service, vehicle and doorstep address), **Receipt**, and details.
- **Receipt**: a clean printable page (works in light and dark mode). *Download / print* uses the browser's Save as PDF.
- **Next service reminder**: after a job is completed, My Bookings asks "Want a reminder for the next one?" with *In 3 / 6 / 12 months*, a date, or *No thanks*. It creates a Service reminder for that vehicle on the Reminders page (setting it again moves it, it doesn't duplicate). It's also in the booking details.
- **Dashboard**: "My Bookings" panel with upcoming bookings first (tagged *Upcoming*); clicking one opens it on My Bookings.
- **My Vehicles**: cards in a 2–3 column grid instead of one stretched card; each card shows its last or next service, and **History** opens the vehicle's service history (services done, money spent, upcoming, each booking).
- **Find Mechanics**: **vehicle-type filter** (cars / bikes / commercial) based on the vehicle types mechanics choose; cards show the vehicle types.
- **Profile**: **upload a profile photo** (Multer, JPG/PNG/WEBP up to 3 MB) from the camera button on your avatar. It shows in the top-right corner of every page. Bookings moved to My Bookings, so Profile is just your details and settings.
- Booking notifications now open My Bookings.

### API
- `PUT /mechanic/blocked`, `GET /mechanic/calendar?month=YYYY-MM`, `GET /mechanic/customers/:id`
- `POST /auth/me/avatar` (Multer field `avatar`), `DELETE /auth/me/avatar`, public `GET /avatars/:userId`
- `GET /admin/messages?filter&q`, `PATCH /admin/messages/:id`, `DELETE /admin/messages/:id`; `GET /admin/stats` includes `unreadMessages`
- `POST /bookings/:id/reminder` `{date}`, `POST /bookings/:id/reminder/skip`
- `GET /garages/nearby` accepts `vehicleType=car|bike|commercial`

## v3.4: mechanic side and admin control centre

### Mechanics: garages, individual mechanics, or both
- **Register however you work:** *I have a garage*, *I go to the customer* (individual/doorstep mechanic, no shop needed), or both. Doorstep mechanics set a travel distance and visit fee. Everyone picks vehicle types (cars, bikes, commercial) and experience.
- Individual mechanics' home base is never shown: customers see the area, and the pin is rounded to about 1 km.
- **The full portal opens straight after registering**, with a set-up checklist. Services, hours, days off and capacity can be done while waiting for approval. Booking pages show "Unlocks once you're approved" instead of an empty page.
- **Online / Offline switch** in every mechanic page header (one click; offline declines pending requests and hides you from booking).
- **Days off (holidays):** pick dates with a reason. Customers can't book those days, and pending requests on them are declined automatically.
- **Customer location on every request and job:** a doorstep address or where they booked from, with the distance, a map (your base, the customer and a line between) and a **Directions** button (Google Maps).
- **"I'm on my way"** step for doorstep jobs (new *On the way* status the customer sees).
- **Jobs map** page: all active requests and jobs, nearby SOS, and your travel radius on one map.
- **Earnings** page: per-day chart (7/30/90 days), totals, average per job, doorstep jobs, top services, recent jobs.
- **How you work** card on Hours & status: switch workshop/doorstep, travel distance and visit fee at any time.

### Customers
- Find Mechanics shows **Workshop**, **Comes to you · ₹fee** and **Individual mechanic** tags, with a filter for *Garages + doorstep / I'll visit a garage / Comes to me*.
- Booking asks **Visit the garage** or **Come to me**. For doorstep it shows a map to pin your location plus an address/landmark field, and the server checks you're inside the travel radius.
- Garage details show experience, vehicle types, travel area and upcoming days off.

### Admin control centre
- **Overview:** 6 KPI cards; a trend chart (new bookings / completed / revenue / sign-ups over 7, 14 or 30 days); bookings by status; provider mix; a **map of every garage and mechanic** coloured by status with travel-radius rings; a **live activity feed**; the review queue and top garages. Auto-refreshes every 30 s.
- **Bookings:** every booking with search, status, workshop/doorstep and date filters; a detail window with map and timeline; cancel with a reason (both sides notified); **CSV export**.
- **SOS monitor:** live map and list (refreshes every 15 s); close false alarms.
- **Reviews:** filter all / 1–2 stars / hidden; hide or show reviews (ratings recalculate).
- **Garages & mechanics:** type filter (garages / doorstep / individuals), type column, CSV export. The review window has **Details / Performance / Reviews** tabs (bookings by status, revenue, acceptance rate, recent bookings).
- **Users:** click a row for details (vehicles, bookings, spend or earnings, garage), mechanics show their garage and type, blocked-only filter, CSV export.
- **Announcements:** send a message to everyone, customers or mechanics (appears in their bell).

### Fixes
- Leaflet maps no longer crash when you leave a page during their first zoom (auto-fit now runs without animation).

## v3.3: requested UI changes
- **Map popup "View Details"** now opens the full garage details window (services, prices, hours, photos, reviews). Before, it only re-selected the garage, which looked like nothing happened.
- **Flexible time:** the slider is replaced by 4 boxes (±15 / ±30 / ±45 / ±60 min). Once you've picked a slot, each box shows the actual window, e.g. "08:30 – 09:30". The same boxes are used when changing a booking's time in My Profile.
- **My Bookings on the Find Mechanics page:** Active/Past tabs, live status, a countdown while the garage decides, and Accept/Decline for a new time, Cancel, Call and Details (opens that booking in My Profile).
- **Same sizes on every page as the Dashboard:** sidebar, page titles, labels, panels and text now match the Dashboard's sizes (theme.css section 7).
- **Fixed a crash** ("_leaflet_pos") when leaving a page while its map was still zooming. Every map now uses a safe cleanup (`destroyMap`).

## v3.2: fixes from testing with real old data
- **Old v2 bookings blocked new bookings** ("already has an active booking with …"). Those were made with demo garages that no longer exist, so on startup any still-open old booking is closed, and old open SOS requests are marked resolved. The "one active booking per vehicle" rule now only counts real garage bookings.
- **Empty map when you're far from any garage:** Find Mechanics now shows the nearest garage and its distance, with a "Show garages there" button. The dashboard map says the same.

## v3.1: simpler sign-in
- Removed **Google sign-in/sign-up**, the **6-digit email code** and **forgot password**. Sign-up now logs you straight in.
- Kept the email checks at signup: format, typo hints, throwaway domains, the domain-can-receive-mail lookup, and the "already registered" check.
- Changing your email in My Profile now asks for your current password instead of a code.
- On first start, any account still waiting for a code becomes a normal account, and the auto-delete-after-24h rule is removed, so nobody loses their account.

## v3: accounts, garages and real bookings

### Sign-in and accounts
- **Continue with Google** on Login and Signup. The token is verified on the server, and an existing email account is linked instead of duplicated.
- **Real-email check at signup:** format, typo suggestions ("gmial.com"), a throwaway-domain block-list, and a live DNS MX lookup. A 6-digit code is then emailed; the account stays locked until it's entered, and unverified accounts auto-delete after 24 h.
- **Forgot password** with an emailed one-time link (15 min). Resetting signs you out on every device.
- Emails are sent through **Gmail + Nodemailer** (app password). Without credentials they're printed in the server console, so local testing still works.
- Change email (code sent to the new address), and set a password for Google-only accounts.
- Users who sign up with Google are asked once for their phone, city, gender and date of birth.

### Roles: customer, mechanic, admin
- JWT carries the role, and every route group is guarded server-side (`requireRole`). Each role lands on its own home page.
- **Admin panel:** overview stats, an applications queue (oldest first), document and photo preview, approve / reject with a reason / suspend / reactivate garages, and block or unblock users. Create the first admin with `npm run create-admin`.

### Garage (mechanic) portal
- Registration form with a map pin, services (category, price range, duration), weekly hours with a break, capacity, and photos and documents uploaded with Multer.
- Clear screens for *pending*, *rejected (fix & resubmit)* and *suspended*.
- After approval:
  - **Overview:** new requests, today's schedule, live capacity, earnings, rating.
  - **Requests:** accept (choose an exact time inside a flexible window), propose another time, or reject, each with a 15-minute countdown.
  - **Schedule:** start a job, complete it with the amount and notes, cancel with a reason, call the customer, see the timeline.
  - **SOS alerts:** toggle accepting SOS; accept, decline or resolve nearby emergencies.
  - **Services:** add, edit, pause or delete.
  - **Hours & status:** weekly timetable, **temporarily closed until …** (auto-reopens, pending requests in that period are auto-rejected), **permanently closed**, and **customers at a time** (capacity).
  - **Customers** list and **Reviews** with replies.

### Customer side (pages that were too rigid for the new features)
- **Find Mechanics** now shows **real approved garages**; the old random generator is deleted.
  - Live open/closed status, free bays right now, rating or "New".
  - Category filter, an *Open now* filter, a radius option, and favourites.
  - A details window with services and prices, hours, photos and reviews.
- **New booking window:** service → vehicle → date → **free time slots** (computed from hours, break, closures and capacity) → **Exact time** or **Flexible ± 15–60 min** (slider). Past slots are hidden.
- **My Profile → My Bookings:** new statuses with coloured badges and a countdown while waiting.
  - **Accept / decline a proposed time**, **change time** while waiting, cancel before work starts.
  - **Rate and review** after completion, see the garage's reply, see the full history timeline.
  - The old "mark it completed yourself" control was removed: only the garage completes a job, so ratings are genuine.
- **Dashboard:**
  - The map uses real garages.
  - A strip for **Next appointment / New time suggested / Work in progress**.
  - "Active" counts the new statuses, and only finished bookings can be deleted.
- **Emergency SOS:**
  - A live panel shows *Searching (N garages alerted)* → *Help assigned* with the garage's name and a call button.
  - *I'm OK now* and *Cancel* buttons, and history badges.
- **Landing page:** real numbers from the database replace the fake "50,000 users". It shows top-rated real garages and adds a **Register your garage** section.
- Every browser `confirm()` popup was replaced with an in-app dialog (also used to ask for rejection or cancel reasons).

### Visual fixes
- **Light theme black patches removed** everywhere, found with an automated scan of every page (`theme.css` section 4):
  - Dashboard: AI banner, SOS banner, Emergency SOS quick card, hero tags, Add Vehicle and Full Map buttons, health-bar tracks, map buttons and overlays.
  - Mechanics: Use My Location, map controls, legend, favourite buttons, service tags, the info note.
  - Also: SOS hero and buttons, Profile hero, badges and detail tiles, Vehicles action buttons, Reminders calendar arrows, AI chat input and suggestions, Leaflet popups and attribution.
- The SOS "Location status / Share Location" row was missing its styles and showed as raw text and a plain browser button. It's now styled.
- **Phones:** the 90px icon rail squeezed the content and clipped cards on the right. Below 600px it becomes a **bottom tab bar** and pages use the full width.
- Garage hours editor: themed time inputs, with captions on small screens.
- Toasts moved to the top-right so they don't cover action buttons.

---

## v2: React + Express + MongoDB migration

### Architecture
- Multi-page HTML/JS → **React SPA** (Vite + React Router). Every page keeps its original markup, class names and CSS. Each page loads only its own stylesheet, so the per-page CSS files don't clash.
- localStorage / IndexedDB → **Express REST API + MongoDB (Mongoose)**; file uploads via **Multer**.
- Login is real now: **bcrypt** password hashing + **JWT**. Every API query is scoped to the logged-in user.
- Images compressed from **36 MB → 0.6 MB** (the hero image alone was 6.5 MB); 4 unused images removed.
- The 448-line localStorage "sync layer" (setItem monkey-patching, per-user snapshots, 1-second polling loop) is gone. Pages fetch from the API and refresh when data changes or the tab regains focus.

### Security
- Passwords were stored **in plain text**, and the full user object, password included, was copied into `loggedInUser`. Now they're hashed and never returned by the API.
- App pages were reachable without logging in (the redirect was commented out). All app routes now require a login.
- Uploaded files are checked by MIME type **and** extension, size-limited, stored per user and only served to their owner.
- Login/signup and the contact form are rate-limited.

### Bugs fixed
**Auth / profile**
- The password rule rejected special characters (`/^[A-Za-z0-9]{8,}$/`) even though the page said they were optional. The rule is now 8+ characters with at least one letter and one number; symbols are allowed.
- You could change your email to one another account already used, which broke login for both. That's now blocked.
- Date of birth could be in the future. Now blocked.
- "Forgot password?" did nothing. It now explains how to get help.
- "Verified Account" was shown to everyone, and "Member since 2026" was hard-coded. Now: "Active Account", plus your real join year.
- The Notifications / Email switches on Profile reset on every reload. They're now saved to your account.
- `auth.css` pointed to `login-bg.jpg` and `car.jpg`, which never existed (404 on every load). Removed.

**Dashboard**
- "Due today" showed as **"1d left"**, and insurance days were off by one (the old maths counted from 23:59:59). Fixed.
- The REMINDERS card said "Need attention" but counted completed reminders too. It now counts pending ones.
- There were two notification systems (dashboard drawer + shared drawer). Now there's one.
- Expired insurance now shows "Expired" instead of a negative number.

**My Vehicles**
- The stat cards showed hard-coded **2 / 2 / 1** until the script loaded. Now they show real numbers straight away.
- The top search box did nothing. It now filters vehicles (same on Documents and Reminders).
- Mileage at last service could be higher than current mileage, and service dates could be in the future. Both now validated.
- The same registration number could be added twice. Now blocked.
- Documents and reminders were linked to vehicles **by name**, so renaming a vehicle orphaned them. They're now linked by id, and the saved name follows a rename.

**Documents**
- The upload label plus an extra `click()` could open the file picker **twice**. Fixed.
- `fa-shield-check` isn't a Font Awesome Free icon, so it rendered blank. Replaced.
- An expiry date before the issue date was accepted. Now blocked.
- Expired documents weren't counted anywhere. The "Expiring Soon" card now also shows "• N expired".

**Reminders**
- The **"Browser notification" switch never showed a notification.** Real notifications now fire when a reminder is due, once only, even with several tabs or devices open.
- Clicking an empty calendar day silently changed a hidden form field. It now opens "Add Reminder" for that date.
- The status filter said "Pending" but the cards said "Upcoming". They now match.
- The bell badge was hard-coded to "3" in the HTML.
- An unused, out-of-date `reminders.js` sat next to `reminders_fixed.js`. Removed.

**Mechanics**
- The list was re-randomised on every load: different garages, ratings and phone numbers for the same street. It's now stable per area.
- A favourite garage showed as favourited in **every city**, because ids were just the business name. Ids now include the area.
- A fake 2–3 second "search" delay was removed.
- City search now goes through the server, with the User-Agent that OpenStreetMap's usage policy requires.
- Bookings in the past were possible. Now blocked.

**Bookings / history (Profile)**
- Every booking stayed **"Confirmed" forever**, so the Completed/Cancelled filters, "Services Completed" and "Your Rating" could never show anything. You can now mark a booking completed (with amount and rating) or cancel it.

**Emergency SOS**
- A fake "Emergency Contact" with no phone number was pre-filled. Removed.
- An active request **vanished on refresh**, and cancelling it left no record. Status is now saved (Active / Cancelled / Resolved) and shown in history.
- The vehicle card's second line said "Vehicle information" forever. It now shows the registration number.
- "Share Location" retried after a fixed 1.5 s, so it did nothing if GPS was slower. It now waits for the fix.
- An SOS no longer needs a vehicle, and it tries to attach your location automatically.
- New: a "text my location" button per contact, because the panel promised contacts "can be notified" but nothing did that. Also added a tap-to-call 112 link.

**AI Assistant**
- `"hi"` matched inside **"vehicle", "this", "which"**, so lots of questions got "Hello! 👋". `"rc"` matched inside "source" and "search". Keywords are now matched as whole words.
- Service interval answers (6 months / 10,000 km) disagreed with the health score (12 months / 12,000 km). Battery advice said 3 years while the health score used 5. They now agree.
- "Check My Vehicle" only answered about insurance. It now gives a full summary (insurance, next service, health).
- "Diagnose a problem" just listed capabilities. It now asks for symptoms.

**Landing page**
- The contact form only showed `alert()` and threw the message away. Messages are now saved to MongoDB.
- Footer `href="#"` links **crashed** the smooth-scroll script. They now go to the right pages.
- "Learn More" went to the login page. It now scrolls to Features.
- The ripple effect added `<span>`s to buttons but had no CSS, so it did nothing visible. Removed.

**Light theme**
- Many texts were near-invisible white-on-white: the dashboard registration number, list titles, table names, calendar days, AI tool names, booking mechanic names. Bright greens and yellows were also hard to read. All fixed in `theme.css` (section 3), checked with an automated contrast scan.
- The theme now saves to your account, so it follows you across devices.

**General**
- Modals close with **Esc**. Buttons show "Saving..." and can't be double-submitted. Server validation errors show inside the form.
- The notification drawer's shadow no longer peeks in from the right edge.
- The vehicle switcher no longer overflows its card on phones.
