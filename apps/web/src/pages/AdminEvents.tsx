import { useState } from 'react';
import { Link } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { ArrowRight, CalendarDays, Search } from 'lucide-react';
import { api } from '../api/client';
import AppShell from '../components/AppShell';
import { Badge, Field, State } from '../components/ui';

type ManagedEvent = { id: string; name: string; description: string | null; start_at: string; end_at: string; location: string | null; max_capacity: number; access_mode: string; status: string; organizations: { id: string; name: string } };
const date = (value: string) => new Date(value).toLocaleString('es-BO', { dateStyle: 'medium', timeStyle: 'short' });

export default function AdminEvents() {
  const [search, setSearch] = useState('');
  const [status, setStatus] = useState('TODOS');
  const [selected, setSelected] = useState<ManagedEvent | null>(null);
  const query = new URLSearchParams({ search, status });
  const events = useQuery({ queryKey: ['management-events', search, status], queryFn: () => api<ManagedEvent[]>(`/management/events?${query}`) });

  return <AppShell><main className="dashboard">
    <header className="dash-head"><div><span>GESTIÓN DE EVENTOS</span><h1>Eventos</h1><p>Busca, filtra y abre un evento para revisar sus datos.</p></div></header>
    <section className="event-admin-toolbar"><label className="field"><span>Buscar eventos</span><div className="search-input"><Search size={18}/><input value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Nombre, lugar u organización" /></div></label><label className="field"><span>Estado</span><select value={status} onChange={(e) => setStatus(e.target.value)}><option value="TODOS">Todos</option><option value="PROGRAMADO">Programado</option><option value="ACTIVO">Activo</option><option value="FINALIZADO">Finalizado</option><option value="CANCELADO">Cancelado</option></select></label></section>
    {events.isLoading ? <State /> : events.isError ? <State type="error">No se pudo cargar el listado. Verifica tu sesión e inténtalo otra vez.</State> : events.data?.length ? <section className="event-admin-layout">
      <div className="event-admin-list" aria-label="Eventos"><p>{events.data.length} evento(s)</p>{events.data.map((event) => <button key={event.id} className={`event-admin-row ${selected?.id === event.id ? 'is-selected' : ''}`} onClick={() => setSelected(event)}><span className="event-admin-date"><CalendarDays size={17}/>{date(event.start_at)}</span><strong>{event.name}</strong><span>{event.location || 'Lugar por confirmar'} · {event.organizations.name}</span><Badge tone="muted">{event.status}</Badge></button>)}</div>
      <aside className="event-admin-detail">{selected ? <><span>EVENTO SELECCIONADO</span><h2>{selected.name}</h2><p>{selected.description || 'Sin descripción.'}</p><dl><dt>Organización</dt><dd>{selected.organizations.name}</dd><dt>Inicio</dt><dd>{date(selected.start_at)}</dd><dt>Fin</dt><dd>{date(selected.end_at)}</dd><dt>Lugar</dt><dd>{selected.location || 'Por confirmar'}</dd><dt>Aforo configurado</dt><dd>{selected.max_capacity}</dd><dt>Acceso</dt><dd>{selected.access_mode}</dd></dl><Link to={`/admin/events/${selected.id}`}>Abrir espacio del evento <ArrowRight size={17}/></Link></> : <div className="event-admin-empty"><CalendarDays/><h2>Abre un evento</h2><p>Selecciona uno del listado para consultar sus datos.</p></div>}</aside>
    </section> : <State type="empty">No hay eventos que coincidan con estos filtros.</State>}
  </main></AppShell>;
}
