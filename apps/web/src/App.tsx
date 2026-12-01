import { Route, Routes } from "react-router-dom";
import type { ReactNode } from "react";
import Landing from "./pages/Landing";
import { EventsPage, EventDetail } from "./pages/Events";
import { About, Contact } from "./pages/StaticPages";
import { Forgot, Login, Register, Reset } from "./pages/AuthPages";
import { Dashboard, SelectEvent } from "./pages/Dashboards";
import Profile from "./pages/Profile";
import { WristbandsPage } from "./pages/Credentials";
import MyTickets from "./pages/MyTickets";
import { AdminEvents, EventWizard, EventWorkspace, OrganizerEvents, CheckoutPage } from "./pages/EventWizard";
import { ProtectedRoute, RoleGuard } from "./components/ProtectedRoute";
const privateRoute = (path: string) => <ProtectedRoute><RoleGuard path={path}><Dashboard path={path} /></RoleGuard></ProtectedRoute>;
const protectedPage = (page: ReactNode) => <ProtectedRoute allowSelection={false}>{page}</ProtectedRoute>;
const attendeePage = (page: ReactNode) => protectedPage(page);
export default function App() {
  return <Routes>
      <Route path="/" element={<Landing />} />
      <Route path="/about" element={<About />} />
      <Route path="/contact" element={<Contact />} />
      <Route path="/events" element={<EventsPage />} />
      <Route path="/eventos" element={<EventsPage />} />
      <Route path="/events/:id" element={<EventDetail />} />
      <Route path="/eventos/:id" element={<EventDetail />} />
      <Route path="/register" element={<Register />} />
      <Route path="/login" element={<Login />} />
      <Route path="/forgot-password" element={<Forgot />} />
      <Route path="/reset-password" element={<Reset />} />
      <Route path="/supervisor/access" element={privateRoute("/supervisor/access")} />
      <Route path="/supervisor/wristbands" element={protectedPage(<WristbandsPage />)} />
      <Route path="/admin" element={privateRoute("/admin")} />
      <Route path="/app" element={privateRoute("/app")} />
      <Route path="/organizer" element={privateRoute("/organizer")} />
      <Route path="/recharger" element={privateRoute("/recharger")} />
      <Route path="/business" element={privateRoute("/business")} />
      <Route path="/helper" element={privateRoute("/helper")} />
      <Route path="/refunds" element={privateRoute("/refunds")} />
      <Route path="/profile" element={protectedPage(<Profile />)} />
      <Route path="/my-tickets" element={protectedPage(<MyTickets />)} />
      <Route path="/mis-entradas" element={protectedPage(<MyTickets />)} />
      <Route path="/events/:eventId/checkout" element={attendeePage(<CheckoutPage />)} />
      <Route path="/admin/events" element={protectedPage(<AdminEvents />)} />
      <Route path="/organizer/events" element={protectedPage(<OrganizerEvents />)} />
      <Route path="/admin/events/:eventId" element={protectedPage(<EventWorkspace />)} />
      <Route path="/admin/events/new" element={protectedPage(<EventWizard />)} />
      <Route path="/mi-cuenta" element={protectedPage(<Profile />)} />
      <Route path="/select-event" element={protectedPage(<SelectEvent />)} />
      <Route path="*" element={<main />} />
    </Routes>;
}
