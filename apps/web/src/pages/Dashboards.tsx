import { useNavigate, Link } from 'react-router-dom';
import { AlertTriangle, ArrowRight, Boxes, CalendarDays, CalendarPlus, DoorOpen, Headphones, Landmark, ReceiptText, ScrollText, Ticket, TicketCheck, Vault, WalletCards, type LucideIcon } from 'lucide-react';
import { useCurrentUser, useLogout, useSelectContext } from '../api/queries';
import type { Assignment } from '../api/types';
import { bob, dateTimeLong, dateTimeShort, dayLabel, pts, shortDate, untilLabel, useMyWallets, useOverview, type Overview } from '../api/ops';
import { useQuery } from '@tanstack/react-query';
import { api } from '../api/client';
import { eventTheme } from '../api/event-theme';
import { publicImageUrl } from '../api/media-url';
import AppShell from '../components/AppShell';
import { Badge, EmptyState, Meter, PageHeader, Pill, Skeleton, Stat, State } from '../components/ui';
import { auditLabel, roleLabel, STATUS_LABEL, STATUS_TONE } from '../api/ops';

/** Saludo según la hora de Bolivia, no la del navegador. */
const greeting = () => { const h = Number(new Intl.DateTimeFormat('es-BO', { hour: 'numeric', hourCycle: 'h23', timeZone: 'America/La_Paz' }).format(new Date())); return h < 12 ? 'Buenos días' : h < 19 ? 'Buenas tardes' : 'Buenas noches'; };

/** Barras de una sola serie (sin doble eje): cada métrica tiene su propio gráfico y escala. */
function MiniBars({ title, rows, field, color, format }: { title: string; rows: Overview['series']; field: 'tickets' | 'recharges' | 'sales'; color: string; format: (v: string) => string }) {
  const values = rows.map(r => Number(r[field]));
  const max = Math.max(1, ...values);
  const total = values.reduce((a, b) => a + b, 0);
  return <section className="ds-card">
    <div className="ds-card-head"><div><h3 style={{ fontSize: 15 }}>{title}</h3><small>Últimos 14 días</small></div><strong className="ds-mono" style={{ fontSize: 15 }}>{format(String(total))}</strong></div>
    <div className="ds-bars" role="img" aria-label={`${title}: total ${format(String(total))} en 14 días`}>
      {rows.map(row => {
        const value = Number(row[field]);
        return <div key={row.day} title={`${dayLabel(row.day)} · ${format(row[field])}`}><i style={{ height: `${Math.max(value ? 4 : 1.5, (value / max) * 100)}%`, background: value ? color : 'rgba(255,255,255,.08)' }} /><small>{Number(row.day.slice(8, 10))}</small></div>;
      })}
    </div>
  </section>;
}

function AlertLink({ to, icon: Icon, label, count, tone }: { to: string; icon: LucideIcon; label: string; count: number; tone: 'warning' | 'danger' | 'info' }) {
  return <Link to={to} className="alert-row" data-active={count > 0}><span className={`alert-icon ${count ? tone : ''}`}><Icon size={17} aria-hidden /></span><span>{label}</span><b>{count}</b><ArrowRight size={15} aria-hidden /></Link>;
}

function AdminDashboard() {
  const { data, isLoading, isError } = useOverview();
  const { data: session } = useCurrentUser();
  if (isLoading) return <div className="ds-stack"><div className="ds-grid ds-grid-4">{Array.from({ length: 8 }, (_, i) => <Skeleton key={i} height={118} />)}</div><Skeleton height={260} /></div>;
  if (isError || !data) return <State type="error">No se pudo cargar el panel. Revisa la conexión con la API.</State>;
  const attention = data.tickets.pendingPayments + data.support.open + data.settlements.pending + data.cash.toReview + data.stock.out;
  return <div className="ds-stack">
    <PageHeader eyebrow={`${greeting().toUpperCase()}, ${session?.user.firstName?.toUpperCase()}`} title="Centro de control QPass" description={`Cifras reales de todos los eventos · actualizado ${dateTimeShort(data.generatedAt)}`} actions={<><Link className="btn btn-secondary" to="/admin/events">Ver eventos</Link><Link className="button" to="/admin/events/new"><CalendarPlus size={18} aria-hidden />Crear evento</Link></>} />
    <div className="ds-grid ds-grid-4">
      <Stat icon={CalendarDays} label="Eventos en curso" value={data.events.active} foot={`${data.events.upcoming} próximos · ${data.events.total} en total`} tone="info" href="/admin/events?tab=Resumen" />
      <Stat icon={TicketCheck} label="Entradas aprobadas" value={data.tickets.approved.toLocaleString('es-BO')} foot={`Ingresos ${bob(data.tickets.revenue)}`} tone="success" />
      <Stat icon={WalletCards} label="Recargas netas" value={bob(data.wallet.recharges)} foot={`${data.wallet.rechargeCount} recargas · ${pts(data.wallet.outstandingPoints)} en billeteras`} tone="accent" />
      <Stat icon={DoorOpen} label="Personas dentro ahora" value={data.inside.toLocaleString('es-BO')} foot="Jornadas en curso" />
      <Stat icon={ReceiptText} label="Ventas de negocios" value={pts(data.sales.points)} foot={`${data.sales.count} ventas registradas`} />
      <Stat icon={Vault} label="Devoluciones" value={bob(data.wallet.refunds)} foot={`${data.wallet.refundCount} entregas en efectivo`} tone="warning" />
      <Stat icon={Landmark} label="Liquidaciones por pagar" value={bob(data.settlements.approvedAmount)} foot={`${data.settlements.approved} aprobadas · ${bob(data.settlements.paidAmount)} pagadas`} tone="info" href="/admin/settlements" />
      <Stat icon={AlertTriangle} label="Puntos vencidos" value={pts(data.wallet.expiredPoints)} foot="Saldo expirado con historial" />
    </div>
    <div className="ds-grid ds-grid-3 dash-charts">
      <MiniBars title="Entradas aprobadas" rows={data.series} field="tickets" color="#7c5cfc" format={bob} />
      <MiniBars title="Recargas" rows={data.series} field="recharges" color="#22d3ee" format={bob} />
      <MiniBars title="Ventas con puntos" rows={data.series} field="sales" color="#2fd28f" format={pts} />
    </div>
    <div className="ds-split">
      <section className="ds-card">
        <div className="ds-card-head"><h2 style={{ fontSize: 19 }}>Próximos eventos y en curso</h2><Link className="s2-text" to="/admin/events">Todos los eventos →</Link></div>
        {!data.upcoming.length ? <EmptyState icon={CalendarDays} title="Sin eventos programados" description="Crea un evento para empezar a vender entradas." action={<Link className="button" to="/admin/events/new">Crear evento</Link>} /> : <div className="ds-stack">{data.upcoming.map(event => {
          const used = event.capacity.confirmed + event.capacity.reserved;
          return <Link key={event.id} to={`/admin/events/${event.id}`} className="upcoming-row event-workspace" style={eventTheme(event)}>
            {event.media_assets_events_logo_asset_idTomedia_assets?.url ? <img src={publicImageUrl(event.media_assets_events_logo_asset_idTomedia_assets.url, 120)} alt="" /> : <span className="upcoming-dot" />}
            <div><b>{event.name}</b><small>{shortDate(event.start_at)} · {event._count.event_days > 1 ? `${event._count.event_days} jornadas` : 'Jornada única'} · {used} entradas</small><Meter value={used} max={event.capacity.total * Math.max(1, event.capacity.days)} /></div>
            <Pill tone={STATUS_TONE[event.status]}>{STATUS_LABEL[event.status] || event.status}</Pill>
          </Link>;
        })}</div>}
      </section>
      <section className="ds-card">
        <div className="ds-card-head"><h2 style={{ fontSize: 19 }}>Requiere atención</h2>{attention ? <Pill tone="warning">{attention} pendientes</Pill> : <Pill tone="success">Al día</Pill>}</div>
        <div className="alert-list">
          <AlertLink to="/admin/payments" icon={ReceiptText} label="Comprobantes por revisar" count={data.tickets.pendingPayments} tone="warning" />
          <AlertLink to="/admin/settlements?status=PENDING" icon={Landmark} label="Liquidaciones por aprobar" count={data.settlements.pending} tone="warning" />
          <AlertLink to="/admin/cash?status=SUBMITTED" icon={Vault} label="Cierres de caja por revisar" count={data.cash.toReview} tone="info" />
          <AlertLink to="/admin/support" icon={Headphones} label="Casos de soporte abiertos" count={data.support.open} tone="info" />
          <AlertLink to="/admin/reports#stock" icon={Boxes} label="Productos agotados" count={data.stock.out} tone="danger" />
          <AlertLink to="/admin/reports#stock" icon={Boxes} label="Productos con stock bajo" count={data.stock.low} tone="warning" />
        </div>
      </section>
    </div>
    <div>
      <section className="ds-card">
        <div className="ds-card-head"><h2 style={{ fontSize: 19 }}>Actividad reciente</h2><Link className="s2-text" to="/admin/audit">Auditoría →</Link></div>
        {!data.recent.length ? <EmptyState icon={ScrollText} title="Sin actividad todavía" /> : <ul className="activity-feed">{data.recent.map(row => <li key={row.id}><span className={row.result === 'SUCCESS' ? 'ok' : 'bad'} /><div><b>{auditLabel(row.action_type)}</b><small>{row.users.first_name} {row.users.last_name}{row.events ? ` · ${row.events.name}` : ''} · {dateTimeShort(row.created_at)}</small></div></li>)}</ul>}
      </section>
    </div>
  </div>;
}

type Ticket = { id: string; valid: boolean; events: { id: string; name: string; start_at: string; location?: string; venue_name?: string; primary_color?: string; accent_color?: string; media_assets_events_banner_asset_idTomedia_assets?: { url: string } }; ticket_types: { name: string; days: { id: string; day_date: string; name: string | null }[] } };

function AttendeeHome() {
  const { data: session } = useCurrentUser();
  const tickets = useQuery({ queryKey: ['my-tickets'], queryFn: () => api<Ticket[]>('/tickets/mine') });
  const wallets = useMyWallets();
  const upcoming = (tickets.data ?? []).filter(t => t.valid && new Date(t.events.start_at).getTime() > Date.now() - 2 * 86_400_000).sort((a, b) => +new Date(a.events.start_at) - +new Date(b.events.start_at));
  const next = upcoming[0];
  const activeWallets = (wallets.data?.wallets ?? []).filter(w => !w.expired);
  return <div className="ds-stack">
    <PageHeader eyebrow={`${greeting().toUpperCase()}, ${session?.user.firstName?.toUpperCase()}`} title="Tu próxima experiencia" description="Entradas, billeteras por evento y compras, en un solo lugar." actions={<Link className="button" to="/eventos">Explorar eventos <ArrowRight size={17} aria-hidden /></Link>} />
    {tickets.isLoading ? <Skeleton height={220} /> : next ? <Link to="/my-tickets" className="next-event event-workspace" style={{ ...eventTheme(next.events), backgroundImage: next.events.media_assets_events_banner_asset_idTomedia_assets?.url ? `linear-gradient(90deg,rgba(6,8,15,.94),rgba(6,8,15,.35)),url(${publicImageUrl(next.events.media_assets_events_banner_asset_idTomedia_assets.url, 1400)})` : undefined }}>
      <Badge>Tu próximo evento</Badge><h2>{next.events.name}</h2>
      <p>{dateTimeLong(next.events.start_at)} · {next.events.venue_name || next.events.location}</p>
      <div className="day-tags">{next.ticket_types.days.length > 1 ? next.ticket_types.days.map(d => <span className="day-tag" key={d.id}>{d.name || d.day_date.slice(0, 10)}</span>) : <span className="day-tag">{next.ticket_types.name}</span>}</div>
      <span className="next-cta">Ver mi QR de acceso <ArrowRight size={16} aria-hidden /></span>
    </Link> : <EmptyState icon={Ticket} title="Aún no tienes entradas próximas" description="Cuando compres o recibas una entrada aparecerá aquí con su QR." action={<Link className="button" to="/eventos">Buscar eventos</Link>} />}
    <div className="ds-grid ds-grid-3">
      <Stat icon={Ticket} label="Entradas válidas" value={(tickets.data ?? []).filter(t => t.valid).length} href="/my-tickets" foot="Ver credenciales" />
      <Stat icon={WalletCards} label="Billeteras activas" value={activeWallets.length} foot={activeWallets.length ? activeWallets.map(w => `${w.event.name}: ${pts(w.balance)}`).slice(0, 2).join(' · ') : 'Una por evento'} tone="accent" href="/mi-billetera" />
      <Stat icon={Headphones} label="¿Necesitas ayuda?" value="Soporte" foot="Crea y sigue tus casos" href="/support" />
    </div>
  </div>;
}

function OrganizerHome() {
  return <div className="ds-stack">
    <PageHeader eyebrow="ORGANIZACIÓN" title="Tus eventos, con datos en tiempo real" description="Consulta aforo, entradas y estado de los eventos de tu organización." />
    <Link to="/organizer/events" className="ds-card is-interactive ds-between"><div className="ds-row"><CalendarDays aria-hidden /><div><b>Eventos asociados</b><p className="ds-muted" style={{ margin: 0 }}>Abrir eventos asignados a tu organización</p></div></div><ArrowRight aria-hidden /></Link>
  </div>;
}

export function Dashboard({ path }: { path: string }) {
  return <AppShell><div className="s2-page">{path === '/admin' ? <AdminDashboard /> : path === '/organizer' ? <OrganizerHome /> : <AttendeeHome />}</div></AppShell>;
}

/** Texto corto del estado operativo de una asignación para el selector. */
function operationLine(assignment: Assignment) {
  const op = assignment.operation;
  if (!op || op.state === 'ALWAYS') return { tone: 'info' as const, text: 'Sin horario: prepara y consulta cuando quieras' };
  if (op.state === 'ACTIVE') return { tone: 'success' as const, text: `En horario${op.currentUntil ? ` ${untilLabel(op.currentUntil)}` : ''}` };
  if (op.state === 'UPCOMING') return { tone: 'warning' as const, text: op.nextFrom ? `Se habilita el ${dateTimeShort(op.nextFrom)}` : 'Próxima asignación' };
  return { tone: 'neutral' as const, text: op.lastUntil ? `Terminó el ${dateTimeShort(op.lastUntil)}` : 'Sin jornadas activas' };
}

/**
 * Selector del evento de trabajo. Agrupa por estado operativo: si hay exactamente una asignación en horario, la sesión
 * entra directo a ella y esta pantalla solo aparece cuando hay que elegir o para ver las próximas.
 */
export function SelectEvent() {
  const { data } = useCurrentUser();
  const select = useSelectContext();
  const logout = useLogout();
  const nav = useNavigate();
  if (!data) return null;
  async function choose(id: string) {
    const session = await select.mutateAsync(id);
    nav(session.homeRoute);
  }
  // En cada grupo: primero lo que está en curso, luego lo próximo (más cercano primero) y al final lo finalizado (más reciente primero).
  const rank = (status: string) => (status === 'ACTIVO' ? 0 : status === 'PROGRAMADO' ? 1 : 2);
  const by = (state: string) => data.assignments.filter(a => (a.operation?.state ?? 'ALWAYS') === state)
    .sort((x, y) => rank(x.events.status) - rank(y.events.status) || (rank(x.events.status) === 2 ? +new Date(y.events.start_at) - +new Date(x.events.start_at) : +new Date(x.events.start_at) - +new Date(y.events.start_at)));
  const groups = [
    { key: 'ACTIVE', title: 'En horario ahora', hint: 'Puedes operar en estas asignaciones.', items: by('ACTIVE') },
    { key: 'ALWAYS', title: 'Negocio y organización', hint: 'Sin horario operativo: preparas antes del evento y consultas después.', items: by('ALWAYS') },
    { key: 'UPCOMING', title: 'Próximas asignaciones', hint: 'Puedes ver el evento; las operaciones se habilitan en tu horario.', items: by('UPCOMING') },
    { key: 'ENDED', title: 'Finalizadas recientemente', hint: 'Para declarar tu caja o revisar lo que hiciste.', items: by('ENDED') },
  ].filter(group => group.items.length);
  return <main className="selector-page"><div>
    <div className="ds-between"><Badge>EVENTO DE TRABAJO</Badge><button type="button" className="s2-text" onClick={() => void logout.mutateAsync().then(() => nav('/login'))}>Cerrar sesión</button></div>
    <h1>Hola, {data.user.firstName}</h1>
    <p>Elige el evento y el rol con el que vas a trabajar. Tus operaciones solo se habilitan dentro de tu horario asignado.</p>
    {!groups.length ? <EmptyState icon={CalendarDays} title="No tienes asignaciones" description="Administración o tu negocio deben asignarte a un evento." /> : groups.map(group => <section key={group.key} className="selector-group" aria-labelledby={`group-${group.key}`}>
      <header><h2 id={`group-${group.key}`}>{group.title}</h2><small>{group.hint}</small></header>
      <div className="assignment-list">{group.items.map(assignment => {
        const line = operationLine(assignment);
        const current = data.currentAssignment?.id === assignment.id;
        return <button key={assignment.id} onClick={() => void choose(assignment.id)} disabled={select.isPending} style={eventTheme(assignment.events)} className={`event-workspace${current ? ' is-current' : ''}`}>
          <div>{assignment.events.media_assets_events_logo_asset_idTomedia_assets?.url && <img className="selector-event-logo" src={publicImageUrl(assignment.events.media_assets_events_logo_asset_idTomedia_assets.url, 160)} alt="" />}
            <small>{assignment.events.start_at ? shortDate(assignment.events.start_at) : ''}{(assignment.events.days ?? 1) > 1 ? ` · ${assignment.events.days} jornadas` : ''}</small>
            <h3>{assignment.events.name}</h3>
            <p>{assignment.events.venue_name || assignment.events.location || 'Ubicación por confirmar'}</p>
            <Pill tone={line.tone}>{line.text}</Pill>{assignment.openCash && <Pill tone="warning">Caja abierta</Pill>}
          </div>
          <span>{roleLabel(assignment.role, assignment.scope)}<ArrowRight aria-hidden /></span>
        </button>;
      })}</div>
    </section>)}
  </div></main>;
}

