import type { ReactNode } from "react";
import { NavLink, useNavigate } from "react-router-dom";
import {
  CalendarDays,
  Home,
  LogOut,
  UserRound,
  QrCode,
  Layers3,
  PackageCheck,
  DoorOpen,
  Wallet,
  Ticket,
  RotateCcw,
  Store,
  ShoppingBag,
} from "lucide-react";
import { useCurrentUser, useLogout } from "../api/queries";
import { Logo } from "./PublicNav";
export default function AppShell({ children }: { children: ReactNode }) {
  const { data } = useCurrentUser();
  const logout = useLogout();
  const nav = useNavigate();
  async function exit() {
    await logout.mutateAsync();
    nav("/login");
  }
  return (
    <div className="app-layout">
      <aside className="sidebar">
        <Logo />
        <div className="user-mini">
          {data?.user.photo?.url ? (
            <img src={data.user.photo.url} alt="" />
          ) : (
            <span>{data?.user.firstName?.[0]}</span>
          )}
          <div>
            <b>
              {data?.user.firstName} {data?.user.lastName}
            </b>
            <small>
              {data?.currentAssignment?.events.name || data?.user.globalRole}
            </small>
          </div>
        </div>
        <nav>
          <NavLink to={data?.homeRoute || "/app"}>
            <Home />
            Inicio
          </NavLink>
          <NavLink to="/profile">
            <UserRound />
            Perfil
          </NavLink>
          <NavLink to="/events">
            <CalendarDays />
            Explorar eventos
          </NavLink>
          <NavLink to="/wallet"><Wallet/>Mi billetera</NavLink>
          {data?.currentAssignment?.role === 'ORGANIZER' && <NavLink to="/organizer/reports/tickets-capacity"><Ticket/>Tickets y capacidad</NavLink>}
          {data?.currentAssignment?.role === 'RECARGADOR' && <NavLink to="/recharger/reversals"><RotateCcw/>Revertir recarga</NavLink>}
          {data?.currentAssignment?.role === 'BUSINESS_USER' && <NavLink to="/business/products"><Store/>Productos y precios</NavLink>}
          {data?.currentAssignment?.role === 'BUSINESS_USER' && <NavLink to="/business/sales"><ShoppingBag/>Compra por QR</NavLink>}
          {data?.user.globalRole === 'ADMIN' && <NavLink to="/admin/access-mode"><QrCode/>Modalidad de acceso</NavLink>}
          {data?.user.globalRole === 'ADMIN' && <NavLink to="/admin/qr-batches"><Layers3/>Lotes QR</NavLink>}
          {data?.currentAssignment?.role === 'SUPERVISOR' && ['MANILLAS','AMBOS'].includes(data.currentAssignment.scope || '') && <NavLink to="/supervisor/wristbands"><PackageCheck/>Asignar manillas</NavLink>}
          {data?.currentAssignment?.role === 'SUPERVISOR' && ['ACCESOS','AMBOS'].includes(data.currentAssignment.scope || '') && <NavLink to="/supervisor/access"><DoorOpen/>Registrar entrada</NavLink>}
        </nav>
        <button className="logout" onClick={exit}>
          <LogOut />
          Cerrar sesión
        </button>
      </aside>
      <main className="app-main">
        <header className="mobile-top">
          <Logo />
          <button onClick={exit}>
            <LogOut />
          </button>
        </header>
        {children}
        <nav className="mobile-nav">
          <NavLink to={data?.homeRoute || "/app"}>
            <Home />
            <span>Inicio</span>
          </NavLink>
          <NavLink to="/events">
            <CalendarDays />
            <span>Eventos</span>
          </NavLink>
          {data?.user.globalRole === 'ADMIN' && <NavLink to="/admin/access-mode"><QrCode/><span>Acceso</span></NavLink>}
          {data?.currentAssignment?.role === 'SUPERVISOR' && ['MANILLAS','AMBOS'].includes(data.currentAssignment.scope || '') && <NavLink to="/supervisor/wristbands"><PackageCheck/><span>Manillas</span></NavLink>}
          {data?.currentAssignment?.role === 'SUPERVISOR' && ['ACCESOS','AMBOS'].includes(data.currentAssignment.scope || '') && <NavLink to="/supervisor/access"><DoorOpen/><span>Acceso</span></NavLink>}
          <NavLink to="/profile">
            <UserRound />
            <span>Perfil</span>
          </NavLink>
        </nav>
      </main>
    </div>
  );
}
