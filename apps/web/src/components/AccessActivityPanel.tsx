import { accessActionLabel, clockTime, useAccessActivity } from '../api/access';
import { State } from './ui';

export function AccessActivityPanel({ eventId, dayId }: { eventId: string; dayId?: string }) {
  const activity = useAccessActivity(eventId, dayId);
  return <section className="s2-panel access-activity">
    <h2>Actividad de la puerta</h2>
    {activity.isLoading ? <State /> : activity.isError ? <State type="error">No se pudo cargar el historial.</State> : activity.data && <>
      <div className="access-summary">
        <div title="Personas dentro en esta jornada"><span>Dentro</span><strong>{activity.data.summary.inside}</strong></div>
        <div><span>Entradas</span><strong>{activity.data.summary.entries}</strong></div>
        <div><span>Salidas</span><strong>{activity.data.summary.exits}</strong></div>
        <div><span>Rechazos</span><strong>{activity.data.summary.denied}</strong></div>
      </div>
      {!activity.data.logs.length ? <State type="empty">Todavía no hay movimientos registrados.</State> : <ol className="access-log">
        {activity.data.logs.map((log) => <li key={log.id} className={log.result === 'DENIED' ? 'is-denied' : ''}>
          <span>{clockTime(log.createdAt)}</span>
          <div>
            <strong>{log.attendee.first_name} {log.attendee.last_name}</strong>
            <small>{accessActionLabel[log.action]} · {log.result === 'AUTHORIZED' ? 'autorizada' : log.reason || 'rechazada'} · {log.credential?.public_code ?? 'sin credencial'}</small>
          </div>
        </li>)}
      </ol>}
    </>}
  </section>;
}
