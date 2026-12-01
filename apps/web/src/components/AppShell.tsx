import type { ReactNode } from "react";
import { NavLink, useNavigate } from "react-router-dom";
import {
  CalendarDays,
  Home,
  LogOut,
  UserRound,
  Ticket,
  DoorOpen,
  Banknote,
  ShoppingCart,
  Wallet,
  ChartNoAxesCombined,
  RotateCcw,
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
          <NavLink to="/my-tickets"><Ticket/>Mis entradas</NavLink>
          <NavLink to="/wallet"><Wallet/>Mi saldo</NavLink>
          {data?.currentAssignment?.role === 'RECARGADOR' && <NavLink to="/recharger"><Banknote/>Recargar saldo</NavLink>}
          {data?.currentAssignment?.role === 'HELPER' && <NavLink to="/helper/cart"><ShoppingCart/>Carrito de venta</NavLink>}
          {data?.currentAssignment?.role === 'BUSINESS_USER' && <NavLink to="/business/sales-history"><ChartNoAxesCombined/>Historial de ventas</NavLink>}
          {data?.currentAssignment?.role === 'SUPERVISOR' && ['ACCESOS','AMBOS'].includes(data.currentAssignment.scope || '') && <NavLink to="/supervisor/access"><DoorOpen/>Registrar accesos</NavLink>}
          {data?.currentAssignment?.role === 'REFUND_OPERATOR' && <NavLink to="/refunds"><RotateCcw/>Devoluciones</NavLink>}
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
          <NavLink to="/my-tickets"><Ticket/><span>Entradas</span></NavLink>
          <NavLink to="/wallet"><Wallet/><span>Saldo</span></NavLink>
          {data?.currentAssignment?.role === 'RECARGADOR' && <NavLink to="/recharger"><Banknote/><span>Recargar</span></NavLink>}
          {data?.currentAssignment?.role === 'HELPER' && <NavLink to="/helper/cart"><ShoppingCart/><span>Carrito</span></NavLink>}
          {data?.currentAssignment?.role === 'BUSINESS_USER' && <NavLink to="/business/sales-history"><ChartNoAxesCombined/><span>Ventas</span></NavLink>}
          {data?.currentAssignment?.role === 'SUPERVISOR' && ['ACCESOS','AMBOS'].includes(data.currentAssignment.scope || '') && <NavLink to="/supervisor/access"><DoorOpen/><span>Acceso</span></NavLink>}
          {data?.currentAssignment?.role === 'REFUND_OPERATOR' && <NavLink to="/refunds"><RotateCcw/><span>Devolución</span></NavLink>}
          <NavLink to="/profile">
            <UserRound />
            <span>Perfil</span>
          </NavLink>
        </nav>
      </main>
    </div>
  );
}
