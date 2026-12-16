import { Route, Routes } from "react-router-dom";
import { lazy, Suspense, type ReactNode } from "react";
import Landing from "./pages/Landing";
import { EventsPage, EventDetail } from "./pages/Events";
import { About, Contact } from "./pages/StaticPages";
import { Forgot, Login, Register, Reset } from "./pages/AuthPages";
import { Dashboard, SelectEvent } from "./pages/Dashboards";
import Profile from "./pages/Profile";
import { AdminRoute, AssignmentRoute, AttendeeRoute, ProtectedRoute, RoleGuard } from "./components/ProtectedRoute";
const loadSprint2 = () => import('./pages/Sprint2');
const AdminEvents = lazy(() => loadSprint2().then((m) => ({ default: m.AdminEvents })));
const Checkout = lazy(() => loadSprint2().then((m) => ({ default: m.Checkout })));
const EventWizard = lazy(() => import('./pages/EventWizard'));
const EventWorkspace = lazy(() => loadSprint2().then((m) => ({ default: m.EventWorkspace })));
const MyOrders = lazy(() => loadSprint2().then((m) => ({ default: m.MyOrders })));
const MyTickets = lazy(() => loadSprint2().then((m) => ({ default: m.MyTickets })));
const OrderDetail = lazy(() => loadSprint2().then((m) => ({ default: m.OrderDetail })));
const OrganizerEvents = lazy(() => loadSprint2().then((m) => ({ default: m.OrganizerEvents })));
const OrganizerEventDetail = lazy(() => loadSprint2().then((m) => ({ default: m.OrganizerEventDetail })));
const WristbandsPage = lazy(() => import('./pages/Credentials').then((m) => ({ default: m.WristbandsPage })));
const AccessControlPage = lazy(() => import('./pages/AccessControl').then((m) => ({ default: m.AccessControlPage })));
const WalletPage = lazy(() => import('./pages/Wallet'));
const RechargerPage = lazy(() => import('./pages/Recharger'));
const BusinessPage = lazy(() => import('./pages/Business'));
const HelperSales = lazy(() => import('./pages/HelperSales'));
const RefundsPage = lazy(() => import('./pages/Refunds'));
const SupportPage = lazy(() => import('./pages/Support'));
const loadAdminOps = () => import('./pages/AdminOps');
const AdminSettlements = lazy(() => loadAdminOps().then((m) => ({ default: m.AdminSettlements })));
const AdminCash = lazy(() => loadAdminOps().then((m) => ({ default: m.AdminCash })));
const AdminStaff = lazy(() => loadAdminOps().then((m) => ({ default: m.AdminStaff })));
const AdminAudit = lazy(() => loadAdminOps().then((m) => ({ default: m.AdminAudit })));
const SettlementPayPage = lazy(() => loadAdminOps().then((m) => ({ default: m.SettlementPayPage })));
const InvitationPage = lazy(() => import('./pages/Invitation'));
const loadAdminHub = () => import('./pages/AdminHub');
const AdminPayments = lazy(() => loadAdminHub().then((m) => ({ default: m.AdminPayments })));
const AdminBusinesses = lazy(() => loadAdminHub().then((m) => ({ default: m.AdminBusinesses })));
const AdminReports = lazy(() => loadAdminHub().then((m) => ({ default: m.AdminReports })));
const privateRoute = (path: string) => (
  <ProtectedRoute>
    <RoleGuard path={path}>
      <Dashboard path={path} />
    </RoleGuard>
  </ProtectedRoute>
);
const protectedPage = (page: ReactNode) => (
  <ProtectedRoute allowSelection={false}>{page}</ProtectedRoute>
);
const attendeePage = (page: ReactNode) => protectedPage(<AttendeeRoute>{page}</AttendeeRoute>);
const adminPage = (page: ReactNode) => <ProtectedRoute allowSelection={false}><AdminRoute>{page}</AdminRoute></ProtectedRoute>;
const assignmentPage = (role: string, page: ReactNode, scope?: string) => <ProtectedRoute><AssignmentRoute role={role} scope={scope}>{page}</AssignmentRoute></ProtectedRoute>;
export default function App() {
  return (
    <Suspense fallback={<main className="s2-page route-loading" aria-busy="true"><span className="route-spinner" /></main>}><Routes>
      <Route path="/" element={<Landing />} />
      <Route path="/events" element={<EventsPage />} />
      <Route path="/eventos" element={<EventsPage />} />
      <Route path="/events/:id" element={<EventDetail />} />
      <Route path="/eventos/:id" element={<EventDetail />} />
      <Route
        path="/events/:eventId/checkout"
        element={attendeePage(<Checkout />)}
      />
      <Route path="/about" element={<About />} />
      <Route path="/contact" element={<Contact />} />
      <Route path="/login" element={<Login />} />
      <Route path="/register" element={<Register />} />
      <Route path="/forgot-password" element={<Forgot />} />
      <Route path="/reset-password" element={<Reset />} />
      <Route path="/select-event" element={protectedPage(<SelectEvent />)} />
      <Route path="/profile" element={protectedPage(<Profile />)} />
      <Route path="/mi-cuenta" element={protectedPage(<Profile />)} />
      <Route path="/support" element={protectedPage(<SupportPage />)} />
      <Route path="/admin/support" element={adminPage(<SupportPage admin />)} />
      <Route path="/admin/settlements" element={adminPage(<AdminSettlements />)} />
      <Route path="/admin/cash" element={adminPage(<AdminCash />)} />
      <Route path="/admin/staff" element={adminPage(<AdminStaff />)} />
      <Route path="/admin/audit" element={adminPage(<AdminAudit />)} />
      <Route path="/admin/payments" element={adminPage(<AdminPayments />)} />
      <Route path="/admin/businesses" element={adminPage(<AdminBusinesses />)} />
      <Route path="/admin/reports" element={adminPage(<AdminReports />)} />
      <Route path="/settlements/pay" element={protectedPage(<SettlementPayPage />)} />
      <Route path="/invitacion" element={<InvitationPage />} />
      <Route path="/mi-billetera" element={attendeePage(<WalletPage />)} />
      <Route path="/my-orders" element={attendeePage(<MyOrders />)} />
      <Route path="/my-tickets" element={attendeePage(<MyTickets />)} />
      <Route path="/mis-entradas" element={attendeePage(<MyTickets />)} />
      <Route path="/orders/:orderId" element={attendeePage(<OrderDetail />)} />
      <Route path="/admin" element={privateRoute("/admin")} />
      <Route path="/admin/events" element={adminPage(<AdminEvents />)} />
      <Route
        path="/admin/events/new"
        element={adminPage(<EventWizard />)}
      />
      <Route
        path="/admin/events/:eventId"
        element={adminPage(<EventWorkspace />)}
      />
      <Route path="/app" element={privateRoute("/app")} />
      <Route path="/organizer" element={privateRoute("/organizer")} />
      <Route
        path="/organizer/events"
        element={assignmentPage('ORGANIZER', <OrganizerEvents />)}
      />
      <Route path="/organizer/events/:eventId" element={assignmentPage('ORGANIZER', <OrganizerEventDetail />)} />
      <Route
        path="/supervisor/access"
        element={assignmentPage('SUPERVISOR', <AccessControlPage />, 'ACCESOS')}
      />
      <Route
        path="/supervisor/wristbands"
        element={assignmentPage('SUPERVISOR', <WristbandsPage />, 'MANILLAS')}
      />
      <Route path="/recharger" element={assignmentPage('RECARGADOR', <RechargerPage />)} />
      <Route path="/business" element={assignmentPage('BUSINESS_USER', <BusinessPage />)} />
      <Route path="/business/stores" element={assignmentPage('BUSINESS_USER', <BusinessPage section="stores" />)} />
      <Route path="/business/products" element={assignmentPage('BUSINESS_USER', <BusinessPage section="products" />)} />
      <Route path="/business/helpers" element={assignmentPage('BUSINESS_USER', <BusinessPage section="helpers" />)} />
      <Route path="/business/sales" element={assignmentPage('BUSINESS_USER', <BusinessPage section="sales" />)} />
      <Route path="/business/settlements" element={assignmentPage('BUSINESS_USER', <BusinessPage section="settlements" />)} />
      <Route path="/helper" element={assignmentPage('HELPER', <HelperSales />)} />
      <Route path="/refunds" element={assignmentPage('REFUND_OPERATOR', <RefundsPage />)} />
      <Route path="*" element={<Landing />} />
    </Routes></Suspense>
  );
}
