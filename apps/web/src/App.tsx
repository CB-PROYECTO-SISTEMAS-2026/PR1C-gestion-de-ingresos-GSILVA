import { Route, Routes } from 'react-router-dom';
import Landing from './pages/Landing';
import { EventsPage, EventDetail } from './pages/Events';
import { About, Contact } from './pages/StaticPages';
import { Login, Register } from './pages/AuthPages';
import { Dashboard } from './pages/Dashboards';
import { ProtectedRoute, RoleGuard } from './components/ProtectedRoute';
import AccessModePage from './pages/AccessModePage';
import QrBatchesPage from './pages/QrBatchesPage';
import WristbandAssignmentPage from './pages/WristbandAssignmentPage';
import EntryScanPage from './pages/EntryScanPage';
import WalletHistoryPage from './pages/WalletHistoryPage';
import WalletReversalsPage from './pages/WalletReversalsPage';
import BusinessProductsPage from './pages/BusinessProductsPage';
import QrSalePage from './pages/QrSalePage';
import TicketCapacityReportPage from './pages/TicketCapacityReportPage';

export default function App() {
  return <Routes>
    <Route path="/" element={<Landing />} />
    <Route path="/events" element={<EventsPage />} />
    <Route path="/eventos" element={<EventsPage />} />
    <Route path="/events/:id" element={<EventDetail />} />
    <Route path="/eventos/:id" element={<EventDetail />} />
    <Route path="/about" element={<About />} />
    <Route path="/contact" element={<Contact />} />
    <Route path="/login" element={<Login />} />
    <Route path="/register" element={<Register />} />
    <Route path="/admin" element={<ProtectedRoute><RoleGuard path="/admin"><Dashboard path="/admin" /></RoleGuard></ProtectedRoute>} />
    <Route path="/organizer" element={<ProtectedRoute><RoleGuard path="/organizer"><Dashboard path="/organizer" /></RoleGuard></ProtectedRoute>} />
    <Route path="/organizer/reports/tickets-capacity" element={<ProtectedRoute><TicketCapacityReportPage /></ProtectedRoute>} />
    <Route path="/admin/access-mode" element={<ProtectedRoute><RoleGuard path="/admin"><AccessModePage /></RoleGuard></ProtectedRoute>} />
    <Route path="/admin/qr-batches" element={<ProtectedRoute><RoleGuard path="/admin"><QrBatchesPage /></RoleGuard></ProtectedRoute>} />
    <Route path="/supervisor/wristbands" element={<ProtectedRoute><RoleGuard path="/supervisor/wristbands"><WristbandAssignmentPage /></RoleGuard></ProtectedRoute>} />
    <Route path="/supervisor/access" element={<ProtectedRoute><RoleGuard path="/supervisor/access"><EntryScanPage /></RoleGuard></ProtectedRoute>} />
    <Route path="/wallet" element={<ProtectedRoute><WalletHistoryPage /></ProtectedRoute>} />
    <Route path="/recharger/reversals" element={<ProtectedRoute><RoleGuard path="/recharger"><WalletReversalsPage /></RoleGuard></ProtectedRoute>} />
    <Route path="/business/products" element={<ProtectedRoute><RoleGuard path="/business"><BusinessProductsPage /></RoleGuard></ProtectedRoute>} />
    <Route path="/business/sales" element={<ProtectedRoute><RoleGuard path="/business"><QrSalePage /></RoleGuard></ProtectedRoute>} />
    <Route path="*" element={<main className="public-page"><h1>Página no encontrada</h1></main>} />
  </Routes>;
}
