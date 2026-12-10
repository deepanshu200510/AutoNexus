const express = require("express");
const { requireAuth, requireRole, requireCompleteProfile } = require("../middleware/auth");
const { documentUpload, garageUpload, avatarUpload } = require("../middleware/upload");
const rateLimit = require("../middleware/rateLimit");

const auth = require("../controllers/authController");
const vehicles = require("../controllers/vehicleController");
const documents = require("../controllers/documentController");
const reminders = require("../controllers/reminderController");
const bookings = require("../controllers/bookingController");
const garages = require("../controllers/mechanicController");
const garage = require("../controllers/garageController");
const sos = require("../controllers/sosController");
const assistant = require("../controllers/assistantController");
const notifications = require("../controllers/notificationController");
const dashboard = require("../controllers/dashboardController");
const contactMessages = require("../controllers/contactMessageController");
const admin = require("../controllers/adminController");
const publicInfo = require("../controllers/publicController");

const router = express.Router();

const authLimiter = rateLimit({ windowMs: 15 * 60 * 1000, max: 40, message: "Too many attempts. Please wait a few minutes and try again." });
const codeLimiter = rateLimit({ windowMs: 15 * 60 * 1000, max: 20, message: "Too many attempts. Please wait a few minutes and try again." });
const contactLimiter = rateLimit({ windowMs: 60 * 60 * 1000, max: 10, message: "Too many messages. Please try again later." });

/* =========================================================
   PUBLIC (no login)
   ========================================================= */
router.get("/health", (req, res) => res.json({ status: "ok", time: new Date().toISOString() }));
router.get("/public/stats", publicInfo.stats);
router.post("/auth/check-email", codeLimiter, auth.checkEmail);
router.post("/auth/signup", authLimiter, auth.signup);
router.post("/auth/login", authLimiter, auth.login);
router.post("/contact-messages", contactLimiter, contactMessages.create);
router.get("/avatars/:userId", auth.avatar);

/* =========================================================
   ANY SIGNED-IN USER (customer, mechanic or admin)
   ========================================================= */
router.use(requireAuth);

router.get("/auth/me", auth.me);
router.put("/auth/me", auth.updateProfile);
router.put("/auth/me/password", auth.changePassword);
router.patch("/auth/me/settings", auth.updateSettings);
router.patch("/auth/me/email", authLimiter, auth.changeEmail);
router.post("/auth/me/avatar", avatarUpload, auth.uploadAvatar);
router.delete("/auth/me/avatar", auth.removeAvatar);

router.get("/notifications", notifications.list);
router.patch("/notifications/read-all", notifications.markAllRead);
router.patch("/notifications/:id/read", notifications.markRead);

router.get("/geocode", garages.geocode);
router.get("/geocode/reverse", garages.reverseGeocode);

/* =========================================================
   ADMIN ONLY
   ========================================================= */
const adminRouter = express.Router();
adminRouter.use(requireRole("admin"));
adminRouter.get("/stats", admin.stats);
adminRouter.get("/garages", admin.listGarages);
adminRouter.get("/garages/:id", admin.getGarage);
adminRouter.get("/garages/:id/files/:fileId", admin.garageFile);
adminRouter.post("/garages/:id/approve", admin.approve);
adminRouter.post("/garages/:id/reject", admin.reject);
adminRouter.post("/garages/:id/suspend", admin.suspend);
adminRouter.post("/garages/:id/reactivate", admin.reactivate);
adminRouter.get("/users", admin.listUsers);
adminRouter.post("/users/:id/block", admin.blockUser);
adminRouter.post("/users/:id/unblock", admin.unblockUser);
adminRouter.get("/users/:id", admin.getUser);
adminRouter.get("/bookings", admin.listBookings);
adminRouter.post("/bookings/:id/cancel", admin.cancelBooking);
adminRouter.get("/sos", admin.listSos);
adminRouter.post("/sos/:id/resolve", admin.resolveSos);
adminRouter.get("/reviews", admin.listReviews);
adminRouter.post("/reviews/:id/hide", admin.hideReview);
adminRouter.post("/reviews/:id/unhide", admin.unhideReview);
adminRouter.post("/announce", admin.announce);
adminRouter.get("/messages", admin.listMessages);
adminRouter.patch("/messages/:id", admin.updateMessage);
adminRouter.delete("/messages/:id", admin.deleteMessage);
router.use("/admin", adminRouter);

/* =========================================================
   MECHANIC ONLY
   ========================================================= */
const mech = express.Router();
mech.use(requireRole("mechanic"), garage.loadGarage);
// Application (works before approval)
mech.get("/garage", garage.getGarage);
mech.post("/garage", garageUpload, garage.apply);
mech.put("/garage", garageUpload, garage.updateGarage);
mech.get("/garage/files/:fileId", garage.garageFile);
mech.delete("/garage/files/:fileId", garage.removeGarageFile);
// Setting up (works while the registration is pending, so everything is ready on approval)
mech.use(garage.requireGarage);
mech.get("/dashboard", garage.dashboard);
mech.post("/services", garage.addService);
mech.put("/services/:serviceId", garage.updateService);
mech.delete("/services/:serviceId", garage.removeService);
mech.put("/hours", garage.updateHours);
mech.put("/holidays", garage.updateHolidays);
mech.put("/blocked", garage.updateBlocked);
mech.patch("/settings", garage.updateSettings);
mech.patch("/availability", garage.updateAvailability);
mech.get("/earnings", garage.earnings);
// Taking bookings and SOS calls (approved only)
mech.use(garage.requireApproved);
mech.get("/bookings", garage.listBookings);
mech.post("/bookings/:id/onway", garage.onTheWay);
mech.post("/bookings/:id/accept", garage.accept);
mech.post("/bookings/:id/reject", garage.reject);
mech.post("/bookings/:id/propose", garage.propose);
mech.post("/bookings/:id/start", garage.start);
mech.post("/bookings/:id/complete", garage.complete);
mech.post("/bookings/:id/cancel", garage.cancel);
mech.get("/calendar", garage.calendar);
mech.get("/customers", garage.customers);
mech.get("/customers/:id", garage.customerDetail);
mech.get("/reviews", garage.reviews);
mech.post("/reviews/:id/reply", garage.replyReview);
mech.get("/sos", sos.mechanicList);
mech.post("/sos/:id/accept", sos.mechanicAccept);
mech.post("/sos/:id/decline", sos.mechanicDecline);
mech.post("/sos/:id/resolve", sos.mechanicResolve);
router.use("/mechanic", mech);

/* =========================================================
   CUSTOMER ONLY (profile must be complete)
   ========================================================= */
const customer = express.Router();
customer.use(requireRole("customer"), requireCompleteProfile);

customer.get("/dashboard", dashboard.summary);

customer.get("/vehicles", vehicles.list);
customer.post("/vehicles", vehicles.create);
customer.put("/vehicles/:id", vehicles.update);
customer.patch("/vehicles/:id/activate", vehicles.activate);
customer.delete("/vehicles/:id", vehicles.remove);

customer.get("/documents", documents.list);
customer.post("/documents", documentUpload.single("file"), documents.create);
customer.put("/documents/:id", documentUpload.single("file"), documents.update);
customer.delete("/documents/:id", documents.remove);
customer.get("/documents/:id/file", documents.file);

customer.get("/reminders", reminders.list);
customer.post("/reminders", reminders.create);
customer.put("/reminders/:id", reminders.update);
customer.patch("/reminders/:id/complete", reminders.setCompleted);
customer.patch("/reminders/:id/notified", reminders.markNotified);
customer.delete("/reminders/:id", reminders.remove);

customer.get("/garages/nearby", garages.nearby);
customer.get("/garages/:id", garages.details);
customer.get("/garages/:id/photos/:photoId", garages.photo);
customer.get("/garages/:id/availability", garages.availability);
customer.get("/mechanics/favorites", garages.listFavorites);
customer.post("/mechanics/favorites", garages.addFavorite);
customer.delete("/mechanics/favorites/:mechanicId", garages.removeFavorite);

customer.get("/bookings", bookings.list);
customer.post("/bookings", bookings.create);
customer.patch("/bookings/:id/time", bookings.changeTime);
customer.post("/bookings/:id/proposal", bookings.respondToProposal);
customer.post("/bookings/:id/cancel", bookings.cancel);
customer.post("/bookings/:id/review", bookings.review);
customer.post("/bookings/:id/reminder", bookings.followUpReminder);
customer.post("/bookings/:id/reminder/skip", bookings.skipFollowUp);
customer.delete("/bookings/:id", bookings.remove);

customer.get("/sos", sos.list);
customer.post("/sos", sos.create);
customer.patch("/sos/:id/cancel", sos.cancel);
customer.patch("/sos/:id/resolve", sos.resolve);
customer.delete("/sos/:id", sos.remove);
customer.get("/contacts", sos.listContacts);
customer.post("/contacts", sos.createContact);
customer.delete("/contacts/:id", sos.removeContact);

customer.get("/assistant/messages", assistant.list);
customer.post("/assistant/messages", assistant.send);
customer.delete("/assistant/messages", assistant.clear);

router.use("/", customer);

module.exports = router;
