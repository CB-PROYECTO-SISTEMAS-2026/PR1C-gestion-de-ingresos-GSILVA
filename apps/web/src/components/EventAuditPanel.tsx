import { useState } from 'react';
import { useEventAudit, type AuditItem } from '../api/access';
import { Badge, State } from './ui';
import { auditLabel as label } from '../api/ops';

function detail(item: AuditItem) {
  const metadata = item.metadata ?? {};
  const parts = [
    typeof metadata.publicCode === 'string' && `Credencial ${metadata.publicCode}`,
    typeof metadata.ticketId === 'string' && `Entrada #${metadata.ticketId}`,
    item.entity_type === 'ORDER' && item.entity_id && `Orden #${item.entity_id}`,
    item.reason,
  ];
  return parts.filter(Boolean).join(' · ');
}

/** Bitácora del evento para administración: filtra por acción y pagina por cursor. */
export function EventAuditPanel({ eventId }: { eventId: string }) {
  const [action, setAction] = useState('');
  const audit = useEventAudit(eventId, action);
  const items = audit.data?.pages.flatMap((page) => page.items) ?? [];
  const actions = audit.data?.pages[0]?.actions ?? [];
  return <section className="s2-panel audit-panel">
    <div className="audit-head">
      <h2>Auditoría del evento</h2>
      <label className="s2-field"><span>Acción</span>
        <select value={action} onChange={(e) => setAction(e.target.value)}>
          <option value="">Todas</option>
          {actions.map((row) => <option key={row.action} value={row.action}>{label(row.action)} ({row.count})</option>)}
        </select>
      </label>
    </div>
    {audit.isLoading ? <State /> : audit.isError ? <State type="error">No se pudo cargar la auditoría.</State>
      : !items.length ? <State type="empty">No hay registros de auditoría para este filtro.</State>
      : <>
        <ol className="audit-list">
          {items.map((item) => <li key={item.id}>
            <time dateTime={item.created_at}>{new Date(item.created_at).toLocaleString('es-BO', { dateStyle: 'medium', timeStyle: 'short', hourCycle: 'h23', timeZone: 'America/La_Paz' })}</time>
            <div>
              <strong>{label(item.action_type)}</strong>
              <small>{item.users.first_name} {item.users.last_name}{item.event_assignments ? ` · ${item.event_assignments.role}${item.event_assignments.scope ? ` ${item.event_assignments.scope}` : ''}` : ' · Administración'}</small>
              {detail(item) && <small>{detail(item)}</small>}
            </div>
            <Badge tone={item.result === 'SUCCESS' ? 'green' : 'red'}>{item.result === 'SUCCESS' ? 'OK' : 'RECHAZO'}</Badge>
          </li>)}
        </ol>
        {audit.hasNextPage && <button type="button" className="s2-outline" disabled={audit.isFetchingNextPage} onClick={() => void audit.fetchNextPage()}>
          {audit.isFetchingNextPage ? 'Cargando…' : 'Cargar registros anteriores'}
        </button>}
      </>}
  </section>;
}
