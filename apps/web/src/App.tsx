import { Route, Routes } from "react-router-dom";
import Landing from "./pages/Landing";
import { About, Contact } from "./pages/StaticPages";
import { Register } from "./pages/AuthPages";
import { Dashboard } from "./pages/Dashboards";
import { ProtectedRoute, RoleGuard } from "./components/ProtectedRoute";
import Profile from "./pages/Profile";
import EventEditor from "./pages/EventEditor";
import AccessHistoryPage from "./pages/AccessHistoryPage";
import WalletAdjustmentPage from "./pages/WalletAdjustmentPage";
import RefundsPage from "./pages/RefundsPage";
import NotificationsPage from "./pages/NotificationsPage";

export default function App() {
  return <Routes>
    <Route path="/" element={<Landing />} />
    <Route path="/about" element={<About />} />
    <Route path="/contact" element={<Contact />} />
    <Route path="/register" element={<Register />} />
    <Route path="/app" element={<ProtectedRoute><RoleGuard path="/app"><Dashboard path="/app" /></RoleGuard></ProtectedRoute>} />
    <Route path="/profile" element={<ProtectedRoute><Profile /></ProtectedRoute>} />
    <Route path="/admin/events/new" element={<ProtectedRoute><RoleGuard path="/admin"><EventEditor /></RoleGuard></ProtectedRoute>} />
    <Route path="/admin/events/:eventId/edit" element={<ProtectedRoute><RoleGuard path="/admin"><EventEditor /></RoleGuard></ProtectedRoute>} />
    <Route path="/admin/wallet-adjustments" element={<ProtectedRoute><RoleGuard path="/admin"><WalletAdjustmentPage /></RoleGuard></ProtectedRoute>} />
    <Route path="/refunds" element={<ProtectedRoute><RoleGuard path="/refunds"><RefundsPage /></RoleGuard></ProtectedRoute>} />
    <Route path="/access-history" element={<ProtectedRoute><AccessHistoryPage /></ProtectedRoute>} />
    <Route path="/notifications" element={<ProtectedRoute><NotificationsPage /></ProtectedRoute>} />
    <Route path="*" element={<main className="public-page"><h1>Página no encontrada</h1></main>} />
  </Routes>;
}
