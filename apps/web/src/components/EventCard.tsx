import {Link} from 'react-router-dom';
import {ArrowUpRight,MapPin} from 'lucide-react';
import type {PublicEvent} from '../api/types';
const date=(v:string)=>new Intl.DateTimeFormat('es-BO',{day:'2-digit',month:'short',year:'numeric'}).format(new Date(v));
export default function EventCard({event}:{event:PublicEvent}){const image=event.media_assets_events_banner_asset_idTomedia_assets?.url;return <Link to={`/events/${event.id}`} className="event-card"><div className="event-image" style={image?{backgroundImage:`linear-gradient(180deg,transparent 25%,rgba(7,10,18,.92)),url(${image})`}:undefined}><span className="event-date">{date(event.start_at)}</span><ArrowUpRight className="event-arrow"/><div className="event-copy"><small>{event.organizations.name}</small><h3>{event.name}</h3><p><MapPin size={15}/>{event.location||'Ubicación por confirmar'}</p></div></div></Link>}
