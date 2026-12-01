import type { ReactNode } from "react";
import { NavLink, useNavigate } from "react-router-dom";
import {
  CalendarDays,
  Home,
  LogOut,
  UserRound,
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
          {data?.user.globalRole === "ADMIN" && <NavLink to="/admin/events"><CalendarDays />Mis eventos</NavLink>}
          {data?.user && <NavLink to="/my-tickets"><CalendarDays />Mis entradas</NavLink>}
          {data?.currentAssignment?.role === "ORGANIZER" && <NavLink to="/organizer/events"><CalendarDays />Eventos asociados</NavLink>}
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
          {data?.user.globalRole === "ADMIN" && <NavLink to="/admin/events"><CalendarDays /><span>Eventos</span></NavLink>}
          {data?.user && <NavLink to="/my-tickets"><CalendarDays /><span>Entradas</span></NavLink>}
          {data?.currentAssignment?.role === "ORGANIZER" && <NavLink to="/organizer/events"><CalendarDays /><span>Eventos</span></NavLink>}
          <NavLink to={data?.homeRoute || "/app"}>
            <Home />
            <span>Inicio</span>
          </NavLink>
          <NavLink to="/events">
            <CalendarDays />
            <span>Eventos</span>
          </NavLink>
          <NavLink to="/profile">
            <UserRound />
            <span>Perfil</span>
          </NavLink>
        </nav>
      </main>
    </div>
  );
}
