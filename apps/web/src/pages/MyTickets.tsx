import { Link } from "react-router-dom";
import { CalendarDays, MapPin, Ticket } from "lucide-react";
import { useQuery } from "@tanstack/react-query";
import { api } from "../api/client";
import AppShell from "../components/AppShell";
import { Badge, State } from "../components/ui";
import { VirtualPass } from "./Credentials";

type MyTicket = { id: string; access_mode: string | null; events: { id: string; name: string; start_at: string; location: string }; ticket_types: { name: string }; access_credentials: { public_code: string; type: string }[] };
const date = (v: string) => new Intl.DateTimeFormat("es-BO", { dateStyle: "medium", timeStyle: "short" }).format(new Date(v));
export default function MyTickets() {
  const { data, isLoading, isError } = useQuery({ queryKey: ["my-tickets"], queryFn: () => api<MyTicket[]>("/tickets/mine") });
  return <AppShell><main className="s2-page"><header className="s2-heading"><div><span>MI CUENTA</span><h1>Mis entradas</h1><p>Entradas aprobadas vinculadas a tu identidad de beneficiario.</p></div></header>
    {isLoading ? <State /> : isError ? <State type="error">No se pudieron cargar tus entradas.</State> : !data?.length ? <State type="empty">Todavía no tienes entradas aprobadas.</State> : <div className="s2-event-grid">{data.map((ticket) => <article className="s2-card" key={ticket.id}><Badge>{ticket.ticket_types.name}</Badge><h2>{ticket.events.name}</h2><div className="s2-facts"><span><CalendarDays size={16} />{date(ticket.events.start_at)}</span><span><MapPin size={16} />{ticket.events.location}</span></div>{ticket.access_mode === 'VIRTUAL' ? <VirtualPass ticketId={ticket.id} /> : ticket.access_credentials.map((credential) => <p key={credential.public_code}><Ticket size={16} /> Manilla: {credential.public_code}</p>)}<Link to={`/events/${ticket.events.id}`}>Ver evento</Link></article>)}</div>}
  </main></AppShell>;
}
