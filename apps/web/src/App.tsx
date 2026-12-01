import { Route, Routes } from 'react-router-dom';
import Landing from './pages/Landing';
import { EventsPage, EventDetail } from './pages/Events';
import { About, Contact } from './pages/StaticPages';
import { Forgot, Login, Reset } from './pages/AuthPages';
import { Dashboard } from './pages/Dashboards';
import { ProtectedRoute, RoleGuard } from './components/ProtectedRoute';
import AdminEvents from './pages/AdminEvents';
import EventWorkspace from './pages/EventWorkspace';
import CheckoutPage from './pages/CheckoutPage';
import PaymentReviewPage from './pages/PaymentReviewPage';
import MyTicketsPage from './pages/MyTicketsPage';
import AccessTransitionPage from './pages/AccessTransitionPage';
import WalletPage from './pages/WalletPage';
import WalletRechargePage from './pages/WalletRechargePage';
import HelperCartPage from './pages/HelperCartPage';
import SalesHistoryPage from './pages/SalesHistoryPage';
import RefundsPage from './pages/RefundsPage';

const operationalHomes = ['/organizer', '/supervisor/wristbands', '/business', '/helper', '/refunds'];

export default function App() {
  return <Routes>
    <Route path="/" element={<Landing />} />
    <Route path="/events" element={<EventsPage />} />
    <Route path="/eventos" element={<EventsPage />} />
    <Route path="/events/:id" element={<EventDetail />} />
    <Route path="/eventos/:id" element={<EventDetail />} />
    <Route path="/events/:id/checkout" element={<ProtectedRoute><CheckoutPage /></ProtectedRoute>} />
    <Route path="/about" element={<About />} />
    <Route path="/contact" element={<Contact />} />
    <Route path="/forgot-password" element={<Forgot />} />
    <Route path="/reset-password" element={<Reset />} />
    <Route path="/login" element={<Login />} />
    <Route path="/admin/events" element={<ProtectedRoute><RoleGuard path="/admin"><AdminEvents /></RoleGuard></ProtectedRoute>} />
    <Route path="/admin/events/:eventId" element={<ProtectedRoute><RoleGuard path="/admin"><EventWorkspace /></RoleGuard></ProtectedRoute>} />
    <Route path="/admin/payments" element={<ProtectedRoute><RoleGuard path="/admin"><PaymentReviewPage /></RoleGuard></ProtectedRoute>} />
    <Route path="/my-tickets" element={<ProtectedRoute><MyTicketsPage /></ProtectedRoute>} />
    <Route path="/wallet" element={<ProtectedRoute><WalletPage /></ProtectedRoute>} />
    <Route path="/recharger" element={<ProtectedRoute><RoleGuard path="/recharger"><WalletRechargePage /></RoleGuard></ProtectedRoute>} />
    <Route path="/helper/cart" element={<ProtectedRoute><RoleGuard path="/helper"><HelperCartPage /></RoleGuard></ProtectedRoute>} />
    <Route path="/business/sales-history" element={<ProtectedRoute><RoleGuard path="/business"><SalesHistoryPage /></RoleGuard></ProtectedRoute>} />
    <Route path="/supervisor/access" element={<ProtectedRoute><RoleGuard path="/supervisor/access"><AccessTransitionPage /></RoleGuard></ProtectedRoute>} />
    {operationalHomes.map((path) => <Route key={path} path={path} element={<ProtectedRoute><RoleGuard path={path}>{path === '/refunds' ? <RefundsPage /> : <Dashboard path={path} />}</RoleGuard></ProtectedRoute>} />)}
    <Route path="*" element={<main className="public-page"><h1>Página no encontrada</h1></main>} />
  </Routes>;
}
