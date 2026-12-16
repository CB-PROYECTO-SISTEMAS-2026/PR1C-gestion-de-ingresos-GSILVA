import { useEffect, useRef, type ReactNode } from "react";
import { Link, useLocation, useNavigate } from "react-router-dom";
import {
  BadgeDollarSign,
  BarChart3,
  Boxes,
  CalendarDays,
  DoorOpen,
  Headphones,
  Home,
  Landmark,
  LayoutDashboard,
  LogOut,
  ReceiptText,
  ScrollText,
  ShieldAlert,
  Store,
  Ticket,
  UserRound,
  Users,
  Vault,
  WalletCards,
  type LucideIcon,
} from "lucide-react";
import { useCurrentUser, useLogout } from "../api/queries";
import { api } from "../api/client";
import { bob, untilLabel } from "../api/ops";
import { useConfirm } from "./confirm";
import type { Session } from "../api/types";
import { publicImageUrl } from "../api/media-url";
import { eventTheme } from "../api/event-theme";
import { roleLabel } from "../api/ops";
import { Logo } from "./PublicNav";

type AppLink = { to: string; label: string; icon: LucideIcon; mobileLabel?: string; section?: string };

/**
 * Menú según las capacidades y asignaciones que devuelve el backend; sidebar y barra móvil comparten esta lista.
 * Administración gestiona y revisa: nunca ve como tareas propias escanear puertas, asignar manillas, vender ni recargar.
 */
function linksFor(session: Session | undefined) {
  const isAdmin = session?.user.globalRole === "ADMIN";
  const attendee = !!session?.capabilities?.attendeeModules && !isAdmin;
  const assignment = session?.currentAssignment;
  const role = assignment?.role;
  const supervises = (scope: "ACCESOS" | "MANILLAS") => role === "SUPERVISOR" && [scope, "AMBOS"].includes(assignment?.scope || "");
  const canPay = (session?.assignments ?? []).some(a => a.role === "REFUND_OPERATOR" && a.can_pay_settlements);
  const links: (AppLink | false)[] = [
    { to: session?.homeRoute || "/app", label: isAdmin ? "Panel de control" : "Inicio", icon: isAdmin ? LayoutDashboard : Home, mobileLabel: "Inicio" },
    isAdmin && { to: "/admin/events", label: "Eventos", icon: CalendarDays, section: "Operación" },
    isAdmin && { to: "/admin/payments", label: "Pagos de entradas", icon: ReceiptText, mobileLabel: "Pagos" },
    isAdmin && { to: "/admin/staff", label: "Personal QPass", icon: Users, mobileLabel: "Personal" },
    isAdmin && { to: "/admin/businesses", label: "Negocios asociados", icon: Store, mobileLabel: "Negocios" },
    isAdmin && { to: "/admin/cash", label: "Cierres de caja", icon: Vault, section: "Finanzas" },
    isAdmin && { to: "/admin/settlements", label: "Liquidaciones", icon: Landmark },
    isAdmin && { to: "/settlements/pay", label: "Entregar liquidaciones", icon: BadgeDollarSign },
    isAdmin && { to: "/admin/reports", label: "Reportes", icon: BarChart3, section: "Control" },
    isAdmin && { to: "/admin/audit", label: "Auditoría", icon: ScrollText },
    role === "ORGANIZER" && { to: "/organizer/events", label: "Eventos asociados", icon: CalendarDays, mobileLabel: "Eventos" },
    supervises("ACCESOS") && { to: "/supervisor/access", label: "Control de puerta", icon: DoorOpen, mobileLabel: "Puerta" },
    supervises("MANILLAS") && { to: "/supervisor/wristbands", label: "Asignar manillas", icon: Ticket, mobileLabel: "Manillas" },
    attendee && { to: "/my-tickets", label: "Mis entradas", icon: Ticket, mobileLabel: "Entradas" },
    attendee && { to: "/mi-billetera", label: "Mi billetera", icon: WalletCards, mobileLabel: "Billetera" },
    attendee && { to: "/my-orders", label: "Mis compras", icon: ReceiptText, mobileLabel: "Compras" },
    role === "RECARGADOR" && { to: "/recharger", label: "Recargar", icon: WalletCards, mobileLabel: "Recargar" },
    role === "BUSINESS_USER" && { to: "/business/products", label: "Productos y stock", icon: Boxes, mobileLabel: "Stock" },
    role === "BUSINESS_USER" && { to: "/business/stores", label: "Tiendas", icon: Store },
    role === "BUSINESS_USER" && { to: "/business/helpers", label: "Ayudantes", icon: Users, mobileLabel: "Ayudantes" },
    role === "BUSINESS_USER" && { to: "/business/sales", label: "Ventas y métricas", icon: BarChart3, mobileLabel: "Ventas" },
    role === "BUSINESS_USER" && { to: "/business/settlements", label: "Liquidaciones", icon: Landmark },
    role === "HELPER" && { to: "/helper", label: "Cobrar", icon: ReceiptText, mobileLabel: "Cobrar" },
    role === "REFUND_OPERATOR" && { to: "/refunds", label: "Devoluciones", icon: WalletCards, mobileLabel: "Devolver" },
    !isAdmin && canPay && { to: "/settlements/pay", label: "Pagar liquidaciones", icon: BadgeDollarSign, mobileLabel: "Pagos" },
    { to: isAdmin ? "/admin/support" : "/support", label: "Soporte", icon: Headphones, section: isAdmin ? undefined : "Cuenta" },
    { to: "/profile", label: "Perfil", icon: UserRound },
    !isAdmin && (session?.assignments?.length || 0) > 1 && { to: "/select-event", label: "Cambiar evento", icon: CalendarDays },
    attendee && { to: "/events", label: "Explorar eventos", icon: CalendarDays, mobileLabel: "Explorar" },
  ];
  // Si el inicio del rol es uno de sus módulos (p. ej. /supervisor/access), se conserva la etiqueta descriptiva.
  const unique = new Map<string, AppLink>();
  for (const link of links) if (link) unique.set(link.to, { ...link, section: unique.get(link.to)?.section ?? link.section });
  return { links: [...unique.values()], attendee };
}

const mobileLimit = 5;

export default function AppShell({ children }: { children: ReactNode }) {
  const { data } = useCurrentUser();
  const logout = useLogout();
  const nav = useNavigate();
  const location = useLocation();
  const { links } = linksFor(data);
  const assignment = data?.currentAssignment;
  const event = assignment?.events;
  const isAdmin = data?.user.globalRole === 'ADMIN';
  const selected = (to: string) => {
    const [path, query = ''] = to.split('?');
    if (location.pathname !== path) return false;
    return new URLSearchParams(location.search).toString() === new URLSearchParams(query).toString();
  };
  // En móvil se prioriza el trabajo del rol: perfil y exploración ceden lugar si no caben.
  const mobileLinks = links.length > mobileLimit ? links.filter((l) => !['/events', '/profile', '/support', '/admin/support', '/select-event'].includes(l.to)).slice(0, mobileLimit) : links;
  const incomplete = data?.profile && (data.profile.documentMissing || (data.profile.photoRequired && data.profile.photoMissing));
  const confirm = useConfirm();
  const operation = assignment?.operation;
  // Profundidad: el fondo se desplaza a otra velocidad que el contenido y las tarjetas brillan bajo el puntero.
  useEffect(() => {
    let frame = 0;
    const onScroll = () => { if (!frame) frame = requestAnimationFrame(() => { document.documentElement.style.setProperty('--app-scroll', String(window.scrollY)); frame = 0; }); };
    const onMove = (event: PointerEvent) => {
      const card = (event.target as HTMLElement | null)?.closest?.('.ds-stat, .s2-panel, .biz-card, .pay-review, .s2-metrics article, .wallet-card, .tk-card') as HTMLElement | null;
      if (!card) return;
      const box = card.getBoundingClientRect();
      card.style.setProperty('--mx', `${event.clientX - box.left}px`);
      card.style.setProperty('--my', `${event.clientY - box.top}px`);
      // Posición normalizada (-0.5 a 0.5) para inclinar en 3D las tarjetas pequeñas.
      card.style.setProperty('--px', ((event.clientX - box.left) / box.width - 0.5).toFixed(3));
      card.style.setProperty('--py', ((event.clientY - box.top) / box.height - 0.5).toFixed(3));
    };
    window.addEventListener('scroll', onScroll, { passive: true });
    window.addEventListener('pointermove', onMove, { passive: true });
    return () => { cancelAnimationFrame(frame); window.removeEventListener('scroll', onScroll); window.removeEventListener('pointermove', onMove); };
  }, []);
  // Transición de entrada al cambiar de pantalla (solo animación; el contenido no se vuelve a montar).
  const mainRef = useRef<HTMLElement>(null);
  useEffect(() => {
    const main = mainRef.current;
    if (!main) return;
    main.classList.remove("page-enter");
    void main.offsetWidth;
    main.classList.add("page-enter");
  }, [location.pathname]);
  /** Si la persona tiene una caja abierta, se le advierte antes de salir; no se le impide (la caja se puede declarar después). */
  async function exit() {
    const cashier = (data?.assignments ?? []).some(a => a.role === "RECARGADOR" || a.role === "REFUND_OPERATOR");
    if (cashier) {
      const open = await api<{ events: { name: string }; summary: { expected: string } }[]>("/cash/me/open").catch(() => []);
      if (open.length) {
        const leave = await confirm({ title: "Tienes una caja abierta", description: `${open.map(row => `${row.events.name}: ${bob(row.summary.expected)} esperados`).join(" · ")}. Si cierras sesión, la caja sigue abierta y deberás declararla después. Lo recomendable es contar el efectivo y cerrarla ahora.`, confirmLabel: "Cerrar sesión igualmente", cancelLabel: "Ir a mi caja", tone: "danger" });
        if (!leave) { nav(data?.homeRoute || "/"); return; }
      }
    }
    await logout.mutateAsync();
    nav("/login");
  }
  return (
    <div className={`app-layout${event && !isAdmin ? ' event-workspace' : ''}`} style={event && !isAdmin ? eventTheme(event) : undefined}>
      <div className="app-ambient" aria-hidden><i /><i /><i /></div>
      <a className="skip-link" href="#contenido">Saltar al contenido</a>
      <aside className="sidebar" aria-label="Navegación principal">
        <Logo />
        <div className="user-mini">
          {data?.user.photo?.url ? (
            <img src={publicImageUrl(data.user.photo.url, 120)} alt="" />
          ) : (
            <span>{data?.user.firstName?.[0]}</span>
          )}
          <div>
            <b>
              {data?.user.firstName} {data?.user.lastName}
            </b>
            <small>
              {isAdmin ? 'Administración QPass' : assignment ? roleLabel(assignment.role, assignment.scope) : 'Asistente'}
            </small>
          </div>
        </div>
        <nav>
          {links.flatMap(({ to, label, icon: Icon, section }) => [
            section ? <span key={`section-${section}`} className="nav-section">{section}</span> : null,
            <Link key={to} to={to} className={selected(to) ? 'active' : ''} aria-current={selected(to) ? 'page' : undefined}>
              <Icon aria-hidden />
              {label}
            </Link>,
          ])}
        </nav>
        <button className="logout" onClick={exit}>
          <LogOut aria-hidden />
          Cerrar sesión
        </button>
      </aside>
      <main className="app-main" id="contenido" ref={mainRef}>
        <header className="mobile-top">
          <Logo />
          <button onClick={exit} aria-label="Cerrar sesión">
            <LogOut />
          </button>
        </header>
        {event && !isAdmin && <div className="context-event" style={{ backgroundImage: event.media_assets_events_banner_asset_idTomedia_assets?.url ? `linear-gradient(90deg,rgba(7,10,18,.95),rgba(7,10,18,.65)),url(${publicImageUrl(event.media_assets_events_banner_asset_idTomedia_assets.url, 1200)})` : undefined }}>
          {event.media_assets_events_logo_asset_idTomedia_assets?.url && <img src={publicImageUrl(event.media_assets_events_logo_asset_idTomedia_assets.url, 240)} alt="" />}
          <div><small>EVENTO ASIGNADO · {roleLabel(assignment?.role, assignment?.scope).toUpperCase()}</small><strong>{event.name}</strong></div>
          {operation && operation.state !== "ALWAYS" && <span className={`context-state is-${operation.state.toLowerCase()}`}>{operation.state === "ACTIVE" ? `En horario${operation.currentUntil ? ` · ${untilLabel(operation.currentUntil)}` : ""}` : operation.state === "UPCOMING" ? "Próxima asignación" : "Horario terminado"}</span>}
        </div>}
        {incomplete && location.pathname !== '/profile' && <div className="profile-banner" role="status"><ShieldAlert aria-hidden /><span>{data!.profile!.documentMissing ? 'Tu cuenta no tiene CI registrado. Lo necesitarás para comprar, ingresar y usar tu billetera.' : 'Agrega tu fotografía de perfil: el personal la usa para verificar tu identidad.'}</span><Link to="/profile" className="btn btn-secondary btn-sm">Completar perfil</Link></div>}
        {children}
        <nav className="mobile-nav" aria-label="Navegación rápida">
          {mobileLinks.map(({ to, label, mobileLabel, icon: Icon }) => (
            <Link key={to} to={to} className={selected(to) ? 'active' : ''} aria-current={selected(to) ? 'page' : undefined}>
              <Icon aria-hidden />
              <span>{mobileLabel || label}</span>
            </Link>
          ))}
        </nav>
      </main>
    </div>
  );
}
