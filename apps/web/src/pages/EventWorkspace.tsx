import { useQuery } from '@tanstack/react-query';
import { ArrowLeft, CalendarDays, MapPin, Ticket, Users } from 'lucide-react';
import { Link, useParams } from 'react-router-dom';
import { api } from '../api/client';
import AppShell from '../components/AppShell';
import { Badge, State } from '../components/ui';

type ManagedEvent = { id: string; name: string; description: string | null; start_at: string; end_at: string; location: string | null; max_capacity: number; access_mode: string; status: string; organizations: { id: string; name: string } };
const date = (value: string) => new Date(value).toLocaleString('es-BO', { dateStyle: 'medium', timeStyle: 'short' });

export default function EventWorkspace() {
  const { eventId } = useParams();
  const event = useQuery({ queryKey: ['management-event', eventId], queryFn: () => api<ManagedEvent>(`/management/events/${eventId}`), enabled: Boolean(eventId) });
  return <AppShell><main className="dashboard">
    {event.isLoading ? <State /> : event.isError || !event.data ? <State type="error">No se pudo abrir el evento.</State> : <>
      <header className="dash-head"><div><span>ESPACIO DEL EVENTO · {event.data.organizations.name}</span><h1>{event.data.name}</h1><p>{event.data.description || 'Administración individual del evento.'}</p></div><Badge tone="muted">{event.data.status}</Badge></header>
      <section className="current-event"><small>CONTEXTO DE ADMINISTRACIÓN</small><h2>{event.data.name}</h2><p>{event.data.organizations.name} · {event.data.location || 'Lugar por confirmar'}</p></section>
      <section className="event-workspace-grid"><article><CalendarDays/><span>Fechas</span><strong>{date(event.data.start_at)}</strong><small>Hasta {date(event.data.end_at)}</small></article><article><MapPin/><span>Ubicación</span><strong>{event.data.location || 'Por confirmar'}</strong><small>Contexto de este evento</small></article><article><Users/><span>Aforo configurado</span><strong>{event.data.max_capacity}</strong><small>Capacidad del evento</small></article><article><Ticket/><span>Modalidad de acceso</span><strong>{event.data.access_mode}</strong><small>Configuración de este evento</small></article></section>
      <Link className="event-workspace-back" to="/admin/events"><ArrowLeft size={18}/> Volver al listado de eventos</Link>
    </>}
  </main></AppShell>;
}
