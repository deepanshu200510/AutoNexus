import { Navigate, Route, Routes } from "react-router-dom";
import AppLayout, { GuestOnly } from "./components/AppLayout";
import Landing from "./pages/Landing";
import Login from "./pages/Login";
import Signup from "./pages/Signup";
import { CompleteProfile, ForgotPassword, ResetPassword, VerifyEmail } from "./pages/AuthPages";
import Dashboard from "./pages/Dashboard";
import Vehicles from "./pages/Vehicles";
import Documents from "./pages/Documents";
import Mechanics from "./pages/Mechanics";
import Reminders from "./pages/Reminders";
import Sos from "./pages/Sos";
import Assistant from "./pages/Assistant";
import Profile from "./pages/Profile";
// Mechanic area
import MechanicArea, { ApprovedOnly } from "./pages/mechanic/MechanicArea";
import MechanicHome from "./pages/mechanic/MechanicHome";
import Requests from "./pages/mechanic/Requests";
import Schedule from "./pages/mechanic/Schedule";
import SosAlerts from "./pages/mechanic/SosAlerts";
import Services from "./pages/mechanic/Services";
import Availability from "./pages/mechanic/Availability";
import { Customers, Reviews } from "./pages/mechanic/CustomersReviews";
import GarageProfile from "./pages/mechanic/GarageProfile";
// Admin area
import AdminArea from "./pages/admin/AdminArea";
import { AdminGarages, AdminOverview, AdminUsers } from "./pages/admin/AdminPages";

const approved = element => <ApprovedOnly>{element}</ApprovedOnly>;

export default function App() {
    return (
        <Routes>
            {/* Public */}
            <Route path="/" element={<Landing />} />
            <Route path="/login" element={<GuestOnly><Login /></GuestOnly>} />
            <Route path="/signup" element={<GuestOnly><Signup /></GuestOnly>} />
            <Route path="/verify-email" element={<VerifyEmail />} />
            <Route path="/forgot-password" element={<ForgotPassword />} />
            <Route path="/reset-password" element={<ResetPassword />} />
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
            </Route>

            {/* Mechanic */}
            <Route path="/mechanic" element={<MechanicArea />}>
                <Route index element={<MechanicHome />} />
                <Route path="requests" element={approved(<Requests />)} />
                <Route path="schedule" element={approved(<Schedule />)} />
                <Route path="sos" element={approved(<SosAlerts />)} />
                <Route path="services" element={approved(<Services />)} />
                <Route path="availability" element={approved(<Availability />)} />
                <Route path="customers" element={approved(<Customers />)} />
                <Route path="reviews" element={approved(<Reviews />)} />
                <Route path="profile" element={approved(<GarageProfile />)} />
            </Route>

            {/* Admin */}
            <Route path="/admin" element={<AdminArea />}>
                <Route index element={<AdminOverview />} />
                <Route path="applications" element={<AdminGarages queue />} />
                <Route path="garages" element={<AdminGarages />} />
                <Route path="users" element={<AdminUsers />} />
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
