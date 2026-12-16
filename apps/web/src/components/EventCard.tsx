import { Link } from 'react-router-dom';
import { ArrowUpRight, CalendarDays, MapPin } from 'lucide-react';
import type { PublicEvent } from '../api/types';
import { eventTheme } from '../api/event-theme';
import { publicImageUrl } from '../api/media-url';

const money = (value: string) => new Intl.NumberFormat('es-BO', { style: 'currency', currency: 'BOB', maximumFractionDigits: 0 }).format(Number(value));
const inBolivia = (value: Date, options: Intl.DateTimeFormatOptions) => new Intl.DateTimeFormat('es-BO', { ...options, timeZone: 'America/La_Paz' }).format(value);

/**
 * Tarjeta pública del evento: foto a sangre, logo sobre vidrio, fecha destacada, lugar, jornadas, modalidad y precio.
 * Todas las tarjetas miden lo mismo (proporción fija) para que la grilla quede alineada.
 */
export default function EventCard({ event }: { event: PublicEvent }) {
  const image = event.media_assets_events_banner_asset_idTomedia_assets?.url;
  const logo = event.media_assets_events_logo_asset_idTomedia_assets?.url;
  const start = new Date(event.start_at);
  const days = event.event_days?.length ?? 1;
  const live = event.status === 'ACTIVO';
  const cancelled = event.status === 'CANCELADO';
  return <Link to={`/events/${event.id}`} className={`ev-card${cancelled ? ' is-cancelled' : ''}${live ? ' is-live' : ''}`} style={eventTheme(event)} aria-label={`${event.name}, ${inBolivia(start, { day: 'numeric', month: 'long' })}${cancelled ? ', cancelado' : ''}`}>
    <div className="ev-media">
      {image ? <img loading="lazy" src={publicImageUrl(image, 800)} alt="" /> : <span className="ev-fallback" />}
    </div>
    <div className="ev-shade" />
    <div className="ev-top">
      <span className="ev-date"><b>{inBolivia(start, { day: 'numeric' })}</b><small>{inBolivia(start, { month: 'short' }).replace('.', '')}</small></span>
      {live && <span className="ev-live"><i />En curso</span>}
      <span className="ev-arrow"><ArrowUpRight aria-hidden /></span>
    </div>
    <div className="ev-body">
      {logo && <span className="ev-logo"><img loading="lazy" src={publicImageUrl(logo, 280)} alt="" /></span>}
      <small className="ev-org">{event.organizations.name}</small>
      <h3>{event.name}</h3>
      <p><MapPin size={15} aria-hidden />{event.venue_name || event.location || 'Ubicación por confirmar'}</p>
      <p className="ev-when"><CalendarDays size={15} aria-hidden />{inBolivia(start, { weekday: 'short', day: 'numeric', month: 'short' })} · {inBolivia(start, { hour: '2-digit', minute: '2-digit', hour12: false })}</p>
      <div className="ev-meta">
        {cancelled && <span className="is-cancelled">Cancelado</span>}
        {days > 1 && <span>{days} jornadas</span>}
        <span>{event.access_mode === 'PHYSICAL_WRISTBAND' ? 'Manilla' : 'QR en el teléfono'}</span>
        {event.price_from != null && !cancelled && <span className="ev-price">Desde {money(event.price_from)}</span>}
      </div>
    </div>
  </Link>;
}
