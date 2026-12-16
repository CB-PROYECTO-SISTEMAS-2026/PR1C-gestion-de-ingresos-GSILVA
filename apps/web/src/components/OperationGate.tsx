import { useEffect, type ReactNode } from 'react';
import { Link } from 'react-router-dom';
import { useQueryClient } from '@tanstack/react-query';
import { CalendarClock, CalendarDays, CheckCircle2, Clock4, Lock, Repeat2 } from 'lucide-react';
import { keys, useCurrentUser } from '../api/queries';
import type { Assignment } from '../api/types';
import { longDate, roleLabel, timeRange, untilLabel } from '../api/ops';
import { eventTheme } from '../api/event-theme';
import { publicImageUrl } from '../api/media-url';
import { Callout, Pill } from './ui';

/** Qué operación hace cada rol, para explicar por qué un evento finalizado ya no la admite. */
const ROLE_WORK: Record<string, { verb: string; afterEnd: boolean }> = {
  RECARGADOR: { verb: 'recargas', afterEnd: false },
  HELPER: { verb: 'ventas', afterEnd: false },
  REFUND_OPERATOR: { verb: 'devoluciones', afterEnd: true },
  SUPERVISOR: { verb: 'operaciones', afterEnd: false },
};

export type OperationView = { assignment: Assignment | null; canOperate: boolean; reason: 'NONE' | 'UPCOMING' | 'ENDED' | 'EVENT_CLOSED' | null };

/**
 * Estado operativo del evento de trabajo actual. La API es la autoridad (responde 403/409 fuera de horario);
 * esto solo evita mostrar formularios que de todos modos serían rechazados.
 */
export function useOperation(): OperationView {
  const { data } = useCurrentUser();
  const assignment = data?.currentAssignment ?? null;
  const op = assignment?.operation;
  if (!assignment) return { assignment, canOperate: false, reason: 'NONE' };
  const status = assignment.events.status;
  // La puerta registra salidas tras el cierre y devoluciones siguen mientras el saldo esté vigente.
  const afterEnd = ROLE_WORK[assignment.role]?.afterEnd || (assignment.role === 'SUPERVISOR' && assignment.scope === 'ACCESOS');
  if (status === 'CANCELADO' && assignment.role !== 'REFUND_OPERATOR') return { assignment, canOperate: false, reason: 'EVENT_CLOSED' };
  if (status === 'FINALIZADO' && !afterEnd) return { assignment, canOperate: false, reason: 'EVENT_CLOSED' };
  if (!op || op.state === 'ACTIVE' || op.state === 'ALWAYS') return { assignment, canOperate: true, reason: null };
  return { assignment, canOperate: false, reason: op.state === 'UPCOMING' ? 'UPCOMING' : 'ENDED' };
}

/** Vuelve a pedir la sesión justo cuando abre o cierra la ventana: los botones se habilitan sin recargar la página. */
function useWindowBoundary(assignment: Assignment | null) {
  const client = useQueryClient();
  const op = assignment?.operation;
  const target = op?.state === 'ACTIVE' ? op.currentUntil : op?.state === 'UPCOMING' ? op.nextFrom : null;
  useEffect(() => {
    if (!target) return;
    const wait = Math.min(Math.max(1_000, new Date(target).getTime() - Date.now() + 1_500), 3_600_000);
    const timer = window.setTimeout(() => void client.invalidateQueries({ queryKey: keys.me }), wait);
    return () => window.clearTimeout(timer);
  }, [client, target]);
}


/**
 * Cabecera operativa de las pantallas de personal. En horario muestra una franja discreta; fuera de horario muestra la
 * tarjeta «Próxima asignación» (o «Tu horario terminó») y oculta el formulario de trabajo con `children`.
 * `always` se renderiza siempre (p. ej. la caja, que se cierra aunque la ventana haya terminado).
 */
export default function OperationGate({ children, always }: { children: ReactNode; always?: ReactNode }) {
  const { data } = useCurrentUser();
  const view = useOperation();
  useWindowBoundary(view.assignment);
  const assignment = view.assignment;
  const others = (data?.assignments.length ?? 0) > 1;
  if (!assignment) return <Callout tone="warning" title="Sin evento de trabajo">No tienes una asignación seleccionada. {others ? <Link to="/select-event">Elige un evento</Link> : 'Administración debe asignarte a un evento.'}</Callout>;
  const op = assignment.operation;
  const event = assignment.events;

  if (view.canOperate) return <>
    {op?.state === 'ACTIVE' && <div className="op-strip" role="status"><CheckCircle2 size={16} aria-hidden /><span><b>Operación habilitada</b>{op.currentUntil ? ` ${untilLabel(op.currentUntil)}` : ''}</span>{others && <Link to="/select-event" className="op-switch"><Repeat2 size={14} aria-hidden />Cambiar evento</Link>}</div>}
    {children}{always}
  </>;

  const work = ROLE_WORK[assignment.role]?.verb ?? 'operaciones';
  const title = view.reason === 'UPCOMING' ? 'Próxima asignación' : view.reason === 'EVENT_CLOSED' ? (event.status === 'CANCELADO' ? 'Evento cancelado' : 'Evento finalizado') : 'Tu horario en este evento terminó';
  const message = view.reason === 'EVENT_CLOSED'
    ? event.status === 'CANCELADO' ? `El evento fue cancelado: ya no se registran ${work}. Su historial se conserva.` : `El evento finalizó: ya no se registran ${work}. Reportes, cierres de caja y liquidaciones siguen disponibles.`
    : op?.message ?? 'No tienes jornadas activas asignadas en este evento.';
  return <>
    <section className="op-gate event-workspace" style={eventTheme(event)} aria-labelledby="op-gate-title">
      <div className="op-gate-media" style={event.media_assets_events_banner_asset_idTomedia_assets?.url ? { backgroundImage: `linear-gradient(90deg,rgba(6,8,15,.92),rgba(6,8,15,.55)),url(${publicImageUrl(event.media_assets_events_banner_asset_idTomedia_assets.url, 1200)})` } : undefined}>
        <span className="op-gate-eyebrow">{view.reason === 'UPCOMING' ? <CalendarClock size={15} aria-hidden /> : <Lock size={15} aria-hidden />}{title}</span>
        <h2 id="op-gate-title">{event.name}</h2>
        <div className="op-gate-tags"><Pill tone="violet">{roleLabel(assignment.role, assignment.scope)}</Pill><Pill tone="neutral"><CalendarDays size={12} aria-hidden /> {longDate(event.start_at)}</Pill>{(event.days ?? 1) > 1 && <Pill tone="neutral">{event.days} jornadas</Pill>}</div>
      </div>
      <div className="op-gate-body">
        <Callout tone={view.reason === 'UPCOMING' ? 'info' : 'warning'} title={view.reason === 'UPCOMING' ? 'Aún no puedes operar' : 'Operaciones cerradas'}>{message}</Callout>
        {!!op?.windows.length && <div className="op-windows"><span><Clock4 size={14} aria-hidden /> Tu horario{assignment.coverage?.custom ? ' (personalizado)' : ''}</span><ul>{op.windows.map(w => <li key={`${w.dayId}-${w.from}`}><b>{w.label}</b><small>{timeRange(w.from, w.until)}</small></li>)}</ul></div>}
        {others && <Link to="/select-event" className="btn btn-secondary btn-sm"><Repeat2 size={15} aria-hidden />Ver mis otras asignaciones</Link>}
      </div>
    </section>
    {always}
  </>;
}
