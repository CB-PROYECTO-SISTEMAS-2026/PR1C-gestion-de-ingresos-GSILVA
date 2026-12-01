import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { Activity, CalendarDays, QrCode, UserRound } from 'lucide-react';
import { api } from '../api/client';
import { useCurrentUser, usePublicEvents } from '../api/queries';
import AppShell from '../components/AppShell';
import { State } from '../components/ui';

type AccessLog = { id: string; eventId: string; user: { id: string; first_name: string; last_name: string; document_number: string | null }; qr: { id: string; public_code: string; status: string } | null; supervisor: { id: string; first_name: string; last_name: string }; action: 'ENTRY' | 'EXIT'; result: 'AUTORIZADO' | 'RECHAZADO'; reason: string | null; occurredAt: string };
export default function AccessHistoryPage() {
  const { data: session } = useCurrentUser();
  const events = usePublicEvents();
  const [selectedEvent, setSelectedEvent] = useState('');
  const isAdmin = session?.user.globalRole === 'ADMIN';
  const eventId = isAdmin ? selectedEvent : session?.currentAssignment?.events.id ?? '';
  const history = useQuery({ queryKey: ['access-history', eventId], enabled: !!eventId, queryFn: () => api<AccessLog[]>(`/management/events/${eventId}/access-logs`) });
  const availableEvents = events.data ?? [];

  return <AppShell><main className="access-history-page"><header><span>OPERACIÓN · AUDITORÍA</span><h1>Historial de accesos</h1><p>Movimientos de entrada y salida, con identidad, credencial, supervisor y resultado.</p></header>
    {isAdmin ? <label className="access-history-event">Evento<select value={eventId} onChange={e => setSelectedEvent(e.target.value)}><option value="">Selecciona un evento</option>{availableEvents.map(event => <option key={event.id} value={event.id}>{event.name}</option>)}</select></label> : <p className="wristband-event">Evento: <strong>{session?.currentAssignment?.events.name}</strong></p>}
    {!eventId ? <State type="empty">Selecciona un evento para consultar sus movimientos.</State> : history.isLoading ? <State/> : history.isError ? <State type="error">No se pudo cargar el historial. Comprueba que tengas permisos en este evento.</State> : !history.data?.length ? <State type="empty">Todavía no hay movimientos registrados en este evento.</State> : <section className="access-history-list">{history.data.map(log => <article key={log.id} className={log.result === 'AUTORIZADO' ? 'approved' : 'denied'}><div className="access-history-icon"><Activity size={18}/></div><div className="access-history-person"><strong>{log.user.first_name} {log.user.last_name}</strong><small><UserRound size={13}/> CI: {log.user.document_number || 'No registrado'}</small></div><div><span className="access-history-action">{log.action === 'ENTRY' ? 'Entrada' : 'Salida'}</span><small><QrCode size={13}/> {log.qr?.public_code || 'QR sin referencia'}</small></div><div><strong>{log.result === 'AUTORIZADO' ? 'Autorizado' : 'Rechazado'}</strong>{log.reason && <small>{log.reason}</small>}</div><div><small>Supervisor</small><span>{log.supervisor.first_name} {log.supervisor.last_name}</span></div><time dateTime={log.occurredAt}><CalendarDays size={13}/>{new Intl.DateTimeFormat('es-BO',{dateStyle:'medium',timeStyle:'short'}).format(new Date(log.occurredAt))}</time></article>)}</section>}
    {history.data?.length === 500 && <small className="access-history-limit">Se muestran los últimos 500 movimientos.</small>}
  </main></AppShell>;
}
