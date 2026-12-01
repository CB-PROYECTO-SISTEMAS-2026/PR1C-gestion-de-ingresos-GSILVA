import { useQuery } from '@tanstack/react-query';
import { CalendarDays, MapPin, Ticket } from 'lucide-react';
import { Link } from 'react-router-dom';
import { api } from '../api/client';
import AppShell from '../components/AppShell';
import { State } from '../components/ui';

type OwnedTicket = { id: string; beneficiaryName: string | null; price: string | null; event: { id: string; name: string; start_at: string; end_at: string; location: string | null; media_assets_events_banner_asset_idTomedia_assets: { url: string } | null }; ticketType: { id: string; name: string }; status: string };

export default function MyTicketsPage() {
  const tickets = useQuery({ queryKey: ['my-tickets'], queryFn: () => api<OwnedTicket[]>('/checkout/my-tickets') });
  return <AppShell><main className="my-tickets-page"><header><span>MI CUENTA</span><h1>Mis entradas</h1><p>Entradas aprobadas asignadas a tu cuenta.</p></header>{tickets.isLoading?<State/>:tickets.isError?<State type="error">No se pudieron cargar tus entradas.</State>:!tickets.data?.length?<State type="empty">Todavía no tienes entradas aprobadas.</State>:<div className="my-ticket-grid">{tickets.data.map((ticket)=><article key={ticket.id} className="my-ticket-card">{ticket.event.media_assets_events_banner_asset_idTomedia_assets?.url&&<img src={ticket.event.media_assets_events_banner_asset_idTomedia_assets.url} alt=""/>}<div className="my-ticket-body"><span>ENTRADA #{ticket.id}</span><h2>{ticket.event.name}</h2><strong>{ticket.ticketType.name}</strong><p><CalendarDays size={15}/>{new Intl.DateTimeFormat('es-BO',{dateStyle:'full',timeStyle:'short'}).format(new Date(ticket.event.start_at))}</p><p><MapPin size={15}/>{ticket.event.location||'Ubicación por confirmar'}</p>{ticket.beneficiaryName&&<small>A nombre de {ticket.beneficiaryName}</small>}<Link to={`/events/${ticket.event.id}`}><Ticket size={16}/>Ver evento</Link></div></article>)}</div>}</main></AppShell>;
}
