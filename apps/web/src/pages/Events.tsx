import { lazy, Suspense, useMemo, useRef, useState } from 'react';
import { useParams, Link } from 'react-router-dom';
import { ArrowLeft, ArrowRight, CalendarDays, Clock3, Hourglass, MapPin, Navigation, QrCode, Search, ShieldCheck, Ticket, WalletCards } from 'lucide-react';
import PublicNav from '../components/PublicNav';
import EventCard from '../components/EventCard';
import { useCurrentUser, usePublicEvent, usePublicEvents } from '../api/queries';
import { eventTheme } from '../api/event-theme';
import { publicImageUrl } from '../api/media-url';
import { Badge, EmptyState, Skeleton, State } from '../components/ui';
import { useMarketingMotion, useSmoothScroll } from '../components/motion';
import Showpiece3D from '../components/Showpiece3D';

const EventMap = lazy(() => import('../components/EventMap'));
// Horas siempre en formato 24 h y en hora de Bolivia.
const format = (date: string, options: Intl.DateTimeFormatOptions) => new Intl.DateTimeFormat('es-BO', { ...options, ...(options.hour ? { hourCycle: 'h23' as const } : {}), timeZone: 'America/La_Paz' }).format(new Date(date));
const money = (value: string | number) => new Intl.NumberFormat('es-BO', { style: 'currency', currency: 'BOB' }).format(Number(value));
const STATUS: Record<string, string> = { PROGRAMADO: 'Próximamente', ACTIVO: 'En curso', FINALIZADO: 'Finalizado', CANCELADO: 'Cancelado' };

type When = 'all' | 'week' | 'month' | 'multi';
export function EventsPage() {
  const { data, isLoading, isError } = usePublicEvents();
  const root = useRef<HTMLElement>(null);
  const [search, setSearch] = useState('');
  const [when, setWhen] = useState<When>('all');
  const [mode, setMode] = useState('');
  useSmoothScroll();
  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    const now = Date.now();
    return (data ?? []).filter(event => {
      if (event.status === 'CANCELADO') return false;
      if (q && ![event.name, event.location, event.venue_name, event.organizations.name].some(v => v?.toLowerCase().includes(q))) return false;
      const start = new Date(event.start_at).getTime();
      if (when === 'week' && start > now + 7 * 86_400_000) return false;
      if (when === 'month' && start > now + 31 * 86_400_000) return false;
      if (when === 'multi' && (event.event_days?.length ?? 1) < 2) return false;
      if (mode && event.access_mode !== mode) return false;
      return true;
    });
  }, [data, search, when, mode]);
  useMarketingMotion(root, [filtered.length]);
  const chips: [When, string][] = [['all', 'Todos'], ['week', 'Esta semana'], ['month', 'Próximos 30 días'], ['multi', 'Varios días']];
  return <><PublicNav /><main ref={root} className="explore">
    <header className="explore-hero"><span>AGENDA QPASS</span><h1 data-reveal>Encuentra tu<br /><em>próxima experiencia.</em></h1><p data-reveal data-delay="0.1">Explora los eventos disponibles, sus jornadas y entradas. Compra para ti o para tus amigos y recibe tu acceso en el teléfono.</p></header>
    <div className="explore-filters" role="search">
      <label className="explore-search"><Search size={18} aria-hidden /><input type="search" placeholder="Buscar por evento, lugar u organizador" value={search} onChange={e => setSearch(e.target.value)} aria-label="Buscar eventos" /></label>
      {chips.map(([value, label]) => <button key={value} type="button" className="chip" aria-pressed={when === value} onClick={() => setWhen(value)}>{label}</button>)}
      <button type="button" className="chip" aria-pressed={mode === 'VIRTUAL_QR'} onClick={() => setMode(mode === 'VIRTUAL_QR' ? '' : 'VIRTUAL_QR')}><QrCode size={14} aria-hidden />QR</button>
      <button type="button" className="chip" aria-pressed={mode === 'PHYSICAL_WRISTBAND'} onClick={() => setMode(mode === 'PHYSICAL_WRISTBAND' ? '' : 'PHYSICAL_WRISTBAND')}><Ticket size={14} aria-hidden />Manilla</button>
    </div>
    {isLoading ? <div className="explore-grid">{[0, 1, 2].map(i => <Skeleton key={i} height={420} />)}</div> : isError ? <div className="explore-grid"><State type="error">No se pudo consultar la agenda.</State></div> : <>
      <p className="explore-count" aria-live="polite">{filtered.length} {filtered.length === 1 ? 'evento' : 'eventos'}</p>
      {filtered.length ? <div className="explore-grid" data-stagger>{filtered.map(event => <EventCard key={event.id} event={event} />)}</div> : <div className="explore-grid"><EmptyState icon={CalendarDays} title={data?.length ? 'Ningún evento coincide con los filtros' : 'No hay eventos próximos publicados'} description={data?.length ? 'Prueba con otra búsqueda o quita los filtros.' : 'Los próximos eventos aparecerán aquí en cuanto sean publicados.'} action={data?.length ? <button type="button" className="btn btn-secondary" onClick={() => { setSearch(''); setWhen('all'); setMode(''); }}>Limpiar filtros</button> : undefined} /></div>}
    </>}
  </main></>;
}

export function EventDetail() {
  const { id = '' } = useParams();
  const { data: event, isLoading, isError } = usePublicEvent(id);
  const { data: session } = useCurrentUser();
  const root = useRef<HTMLElement>(null);
  useSmoothScroll();
  useMarketingMotion(root, [event?.id]);
  if (isLoading) return <><PublicNav /><State /></>;
  if (isError || !event) return <><PublicNav /><main className="public-page"><State type="error">Este evento no está disponible.</State></main></>;
  const operational = !!session && !session.capabilities?.attendeeModules;
  const banner = event.media_assets_events_banner_asset_idTomedia_assets?.url ? publicImageUrl(event.media_assets_events_banner_asset_idTomedia_assets.url, 1800) : undefined;
  const logo = event.media_assets_events_logo_asset_idTomedia_assets?.url ? publicImageUrl(event.media_assets_events_logo_asset_idTomedia_assets.url, 320) : undefined;
  const latitude = Number(event.latitude), longitude = Number(event.longitude);
  const mapped = event.latitude != null && event.longitude != null && Number.isFinite(latitude) && Number.isFinite(longitude) && Math.abs(latitude) <= 90 && Math.abs(longitude) <= 180;
  const directions = mapped ? `${latitude},${longitude}` : [event.address, event.location].filter(Boolean).join(', ');
  const days = event.event_days ?? [];
  const types = event.ticket_types ?? [];
  const cheapest = types.length ? Math.min(...types.map(t => Number(t.price))) : null;
  const dayName = (dayId: string) => { const day = days.find(d => d.id === dayId); return day ? day.name || format(day.start_at, { weekday: 'long', day: 'numeric', month: 'short' }) : ''; };
  const checkout = `/events/${event.id}/checkout`;
  // Un evento finalizado o cancelado sigue visible (enlaces compartidos, historial) pero ya no vende entradas.
  const onSale = event.on_sale ?? (event.status === 'PROGRAMADO' || event.status === 'ACTIVO');
  const closedNotice = event.status === 'CANCELADO' ? 'Este evento fue cancelado por la organización. Si tenías entradas, las verás en «Mis entradas» y el saldo cargado se puede devolver en efectivo.' : 'Este evento ya finalizó. ¡Gracias por acompañarnos!';
  return <><PublicNav /><main ref={root} className="event-detail-page themed-event" style={eventTheme(event)}>
    <section className="ed-hero">
      <div className={`ed-hero-bg${banner ? '' : ' is-fallback'}`} data-parallax="0.25" style={banner ? { backgroundImage: `url(${banner})` } : undefined} aria-hidden />
      <div className="ed-hero-content">
        <Link className="ed-back" to="/events"><ArrowLeft size={16} aria-hidden />Todos los eventos</Link>
        <Badge>{STATUS[event.status] || event.status}</Badge>
        {logo && <img className="ed-hero-logo" src={logo} alt={`Logo de ${event.name}`} data-reveal />}
        <small className="ds-muted">{event.organizations.name}</small>
        <h1 data-reveal>{event.name}</h1>
        <p className="ed-lead" data-reveal data-delay="0.1">{event.description || 'Consulta la información de este evento y elige tu entrada.'}</p>
        <div className="ed-hero-facts" data-reveal data-delay="0.15">
          <span><CalendarDays size={16} aria-hidden />{days.length > 1 ? `${format(days[0].start_at, { day: 'numeric', month: 'short' })} – ${format(days[days.length - 1].end_at, { day: 'numeric', month: 'short', year: 'numeric' })} · ${days.length} jornadas` : format(event.start_at, { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' })}</span>
          <span><Clock3 size={16} aria-hidden />{format(event.start_at, { hour: '2-digit', minute: '2-digit' })}</span>
          <span><MapPin size={16} aria-hidden />{event.venue_name || event.location || 'Por confirmar'}</span>
        </div>
        <div className="ed-cta-row" data-reveal data-delay="0.2">{!onSale ? <p className={`ed-closed is-${event.status.toLowerCase()}`}>{closedNotice}</p> : operational ? <p className="ds-muted">Cuenta operativa: sin compra de entradas.</p> : <Link className="button btn-lg" to={checkout}>Seleccionar entradas <ArrowRight size={18} aria-hidden /></Link>}{cheapest != null && <span className="ds-muted">Desde <b style={{ color: '#fff' }}>{money(cheapest)}</b></span>}</div>
      </div>
      <Showpiece3D kind="ticket" className="ed-hero-3d" data={{ event: event.name, holder: session ? `${session.user.firstName} ${session.user.lastName}` : 'Tu nombre', day: days.length > 1 ? 'Pase completo' : format(event.start_at, { day: 'numeric', month: 'short' }), kind: types[0]?.name, colorA: event.primary_color ?? undefined, colorB: event.accent_color ?? undefined }} />
    </section>

    <div className="ed-body">
      {days.length > 1 && <section aria-labelledby="ed-days"><div className="ed-section-title"><div><span>PROGRAMA</span><h2 id="ed-days">Jornadas del evento</h2></div><p>Un único evento en varios días. Cada entrada indica qué jornadas incluye.</p></div>
        <div className="ed-schedule" data-stagger>{days.map((day, i) => <article className="ed-day" key={day.id}><span className="ed-day-n">DÍA {i + 1}</span><b>{format(day.start_at, { day: '2-digit' })}</b><small>{format(day.start_at, { weekday: 'long', month: 'long' })}</small><strong>{day.name || `Jornada ${i + 1}`}</strong><small>{format(day.start_at, { hour: '2-digit', minute: '2-digit' })} – {format(day.end_at, { hour: '2-digit', minute: '2-digit' })}</small></article>)}</div>
      </section>}

      {!!types.length && <section aria-labelledby="ed-tickets"><div className="ed-section-title"><div><span>ENTRADAS</span><h2 id="ed-tickets">Entradas disponibles</h2></div><p>Cada entrada pertenece a una persona y se valida con su fotografía en la puerta.</p></div>
        <div className="ed-tickets" data-stagger>{types.map(type => <article key={type.id} className={`ed-ticket${type.full_pass ? ' is-full' : ''}`}><div><h3>{type.name}</h3>{type.description && <p>{type.description}</p>}{days.length > 1 && <div className="day-tags" style={{ marginTop: 12 }}>{type.full_pass ? <span className="day-tag full">Pase completo · {days.length} días</span> : type.day_ids?.map(dayId => <span className="day-tag" key={dayId}>{dayName(dayId)}</span>)}</div>}</div><div className="ds-between"><strong>{money(type.price)}</strong>{!operational && onSale && <Link className="btn btn-secondary btn-sm" to={checkout}>Elegir</Link>}</div></article>)}</div>
      </section>}

      <section aria-labelledby="ed-info"><div className="ed-section-title"><div><span>ANTES DE IR</span><h2 id="ed-info">Información útil</h2></div></div>
        <div className="ed-info" data-stagger>
          <article><QrCode aria-hidden /><h3>{event.access_mode === 'PHYSICAL_WRISTBAND' ? 'Manilla física' : 'QR en tu teléfono'}</h3><p>{event.access_mode === 'PHYSICAL_WRISTBAND' ? 'Recibirás una manilla con QR al presentar tu documento. Si compras después del límite, usarás QR virtual.' : 'Tu QR de acceso aparece en Mis entradas cuando se aprueba el pago.'}</p></article>
          <article><WalletCards aria-hidden /><h3>Sin efectivo dentro</h3><p>Recarga puntos con tu mismo QR y paga en las tiendas del evento. Tus puntos solo valen en este evento.</p></article>
          {event.points_expire_at && <article><Hourglass aria-hidden /><h3>Vencimiento de puntos</h3><p>Los puntos de este evento vencen el {format(event.points_expire_at, { day: 'numeric', month: 'long', year: 'numeric' })}. Antes puedes pedir la devolución del saldo.</p></article>}
          <article><ShieldCheck aria-hidden /><h3>Identidad verificada</h3><p>Lleva tu CI: el personal compara tu rostro con la foto de tu cuenta en el acceso y en cada pago.</p></article>
        </div>
      </section>

      <section className={`event-location${mapped ? '' : ' no-map'}`}><div><span>ENCUENTRA EL RECINTO</span><h2>{event.venue_name || event.location || 'Ubicación por confirmar'}</h2>{event.address && <p>{event.address}</p>}{mapped ? <a className="button" href={`https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(directions)}`} target="_blank" rel="noreferrer"><Navigation size={16} aria-hidden />Cómo llegar</a> : <p>El mapa estará disponible cuando el organizador confirme el punto exacto del recinto.</p>}</div>{mapped && <Suspense fallback={<State />}><EventMap latitude={latitude} longitude={longitude} name={event.venue_name || event.name} color={event.primary_color} /></Suspense>}</section>
    </div>
    {!operational && onSale && cheapest != null && <div className="ed-sticky-cta"><div><small>Desde</small><b>{money(cheapest)}</b></div><Link className="button" to={checkout}>Comprar <ArrowRight size={16} aria-hidden /></Link></div>}
  </main></>;
}
