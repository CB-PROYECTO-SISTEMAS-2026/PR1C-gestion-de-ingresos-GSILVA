import { Route, Routes } from 'react-router-dom';
import Landing from './pages/Landing';
import { EventsPage, EventDetail } from './pages/Events';
import { About, Contact } from './pages/StaticPages';
import { Forgot, Reset } from './pages/AuthPages';
import { Dashboard } from './pages/Dashboards';
import { ProtectedRoute, RoleGuard } from './components/ProtectedRoute';
import AdminEvents from './pages/AdminEvents';

const operationalHomes = ['/organizer', '/supervisor/access', '/supervisor/wristbands', '/recharger', '/business', '/helper', '/refunds'];

export default function App() {
  return <Routes>
    <Route path="/" element={<Landing />} />
    <Route path="/events" element={<EventsPage />} />
    <Route path="/eventos" element={<EventsPage />} />
    <Route path="/events/:id" element={<EventDetail />} />
    <Route path="/eventos/:id" element={<EventDetail />} />
    <Route path="/about" element={<About />} />
    <Route path="/contact" element={<Contact />} />
    <Route path="/forgot-password" element={<Forgot />} />
    <Route path="/reset-password" element={<Reset />} />
    <Route path="/admin/events" element={<ProtectedRoute><RoleGuard path="/admin"><AdminEvents /></RoleGuard></ProtectedRoute>} />
    {operationalHomes.map((path) => <Route key={path} path={path} element={<ProtectedRoute><RoleGuard path={path}><Dashboard path={path} /></RoleGuard></ProtectedRoute>} />)}
    <Route path="*" element={<main className="public-page"><h1>Página no encontrada</h1></main>} />
  </Routes>;
}
