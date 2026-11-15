import { Navigate, Route, Routes } from "react-router-dom";
import AppLayout, { GuestOnly } from "./components/AppLayout";
import Landing from "./pages/Landing";
import Login from "./pages/Login";
import Signup from "./pages/Signup";
import { CompleteProfile } from "./pages/AuthPages";
import Dashboard from "./pages/Dashboard";
import Vehicles from "./pages/Vehicles";
import Documents from "./pages/Documents";
import Mechanics from "./pages/Mechanics";
import Reminders from "./pages/Reminders";
import Sos from "./pages/Sos";
import Assistant from "./pages/Assistant";
import Profile from "./pages/Profile";
// Mechanic area
import MechanicArea, { ApprovedOnly, HasGarage } from "./pages/mechanic/MechanicArea";
import MechanicHome from "./pages/mechanic/MechanicHome";
import Requests from "./pages/mechanic/Requests";
import Schedule from "./pages/mechanic/Schedule";
import SosAlerts from "./pages/mechanic/SosAlerts";
import Services from "./pages/mechanic/Services";
import Availability from "./pages/mechanic/Availability";
import { Customers, Reviews } from "./pages/mechanic/CustomersReviews";
import GarageProfile from "./pages/mechanic/GarageProfile";
import JobsMap from "./pages/mechanic/JobsMap";
import Earnings from "./pages/mechanic/Earnings";
// Admin area
import AdminArea from "./pages/admin/AdminArea";
import { AdminGarages, AdminOverview, AdminUsers } from "./pages/admin/AdminPages";
import { AdminAnnounce, AdminBookings, AdminMessages, AdminReviews, AdminSos } from "./pages/admin/AdminTools";
import AccountSettings from "./pages/AccountSettings";
import MyBookings from "./pages/MyBookings";
import Receipt from "./pages/Receipt";
import MechanicCalendar from "./pages/mechanic/Calendar";
import CustomerDetail from "./pages/mechanic/CustomerDetail";

const approved = (element, title, icon) => <ApprovedOnly title={title} icon={icon}>{element}</ApprovedOnly>;
const setup = element => <HasGarage>{element}</HasGarage>;

export default function App() {
    return (
        <Routes>
            {/* Public */}
            <Route path="/" element={<Landing />} />
            <Route path="/login" element={<GuestOnly><Login /></GuestOnly>} />
            <Route path="/signup" element={<GuestOnly><Signup /></GuestOnly>} />
            <Route path="/complete-profile" element={<CompleteProfile />} />

            {/* Customer */}
            <Route element={<AppLayout />}>
                <Route path="/dashboard" element={<Dashboard />} />
                <Route path="/vehicles" element={<Vehicles />} />
                <Route path="/documents" element={<Documents />} />
                <Route path="/mechanics" element={<Mechanics />} />
                <Route path="/reminders" element={<Reminders />} />
                <Route path="/sos" element={<Sos />} />
                <Route path="/assistant" element={<Assistant />} />
                <Route path="/profile" element={<Profile />} />
                <Route path="/bookings" element={<MyBookings />} />
            </Route>
            <Route path="/bookings/:id/receipt" element={<Receipt />} />

            {/* Mechanic */}
            <Route path="/mechanic" element={<MechanicArea />}>
                <Route index element={<MechanicHome />} />
                <Route path="requests" element={approved(<Requests />, "Requests", "fa-inbox")} />
                <Route path="schedule" element={approved(<Schedule />, "Schedule", "fa-calendar-check")} />
                <Route path="calendar" element={approved(<MechanicCalendar />, "Calendar", "fa-calendar-days")} />
                <Route path="map" element={approved(<JobsMap />, "Jobs map", "fa-map-location-dot")} />
                <Route path="sos" element={approved(<SosAlerts />, "SOS alerts", "fa-triangle-exclamation")} />
                <Route path="customers" element={approved(<Customers />, "Customers", "fa-users")} />
                <Route path="customers/:id" element={approved(<CustomerDetail />, "Customer", "fa-user")} />
                <Route path="reviews" element={approved(<Reviews />, "Reviews", "fa-star")} />
                <Route path="services" element={setup(<Services />)} />
                <Route path="availability" element={setup(<Availability />)} />
                <Route path="earnings" element={setup(<Earnings />)} />
                <Route path="profile" element={setup(<GarageProfile />)} />
                <Route path="account" element={<AccountSettings eyebrow="Your account" />} />
            </Route>

            {/* Admin */}
            <Route path="/admin" element={<AdminArea />}>
                <Route index element={<AdminOverview />} />
                <Route path="applications" element={<AdminGarages queue />} />
                <Route path="garages" element={<AdminGarages />} />
                <Route path="users" element={<AdminUsers />} />
                <Route path="bookings" element={<AdminBookings />} />
                <Route path="sos" element={<AdminSos />} />
                <Route path="reviews" element={<AdminReviews />} />
                <Route path="announce" element={<AdminAnnounce />} />
                <Route path="messages" element={<AdminMessages />} />
                <Route path="settings" element={<AccountSettings eyebrow="Admin panel" />} />
            </Route>

            {/* Old .html URLs keep working */}
            <Route path="/index.html" element={<Navigate to="/" replace />} />
            <Route path="/login.html" element={<Navigate to="/login" replace />} />
            <Route path="/signup.html" element={<Navigate to="/signup" replace />} />
            <Route path="/dashboard.html" element={<Navigate to="/dashboard" replace />} />
            <Route path="*" element={<Navigate to="/" replace />} />
        </Routes>
    );
}
