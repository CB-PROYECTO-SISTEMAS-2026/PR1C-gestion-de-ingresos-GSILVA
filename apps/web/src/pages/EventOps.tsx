import { useState, type FormEvent } from 'react';
import { Link } from 'react-router-dom';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { BarChart3, CalendarClock, CalendarPlus, Download, Hourglass, Printer, Store, Users } from 'lucide-react';
import { toast } from 'sonner';
import { api } from '../api/client';
import { bob, dateTimeShort, dayLabel, errorText, longDate, pts, roleLabel, STATUS_LABEL, STATUS_TONE, timeRange, useEventReport, useSettlementPermission, useStaffWindow, type EventReport } from '../api/ops';
import type { OperationInfo } from '../api/types';
import { Button, Callout, EmptyState, Field, Meter, Pill, SelectField, Skeleton, Stat, State } from '../components/ui';
import { useConfirm } from '../components/confirm';
import { InvitationsTable, StaffInviteForm } from './AdminOps';
import { zonedInput, zonedIso } from '../api/tz';

export type WorkspaceDay = { id: string; day_date: string; name: string | null; start_at: string; end_at: string; capacity: number | null; status: string };
type CapacityDay = { id: string; date: string; name: string | null; capacity: number; confirmed: number; reserved: number; available: number; status: string };
// Los campos de fecha y hora se editan en hora de Bolivia, sin depender de la zona del navegador.
const local = (value: string) => zonedInput(value);
const iso = (value: string) => zonedIso(value)!;
const without = <T,>(record: Record<string, T>, key: string) => Object.fromEntries(Object.entries(record).filter(([k]) => k !== key));

/* ---------- Jornadas ---------- */
export function EventDaysPanel({ eventId, days, usage, maxCapacity, onChanged }: { eventId: string; days: WorkspaceDay[]; usage: CapacityDay[]; maxCapacity: number; onChanged: () => void }) {
  const confirm = useConfirm();
  const [form, setForm] = useState({ date: '', name: '', start: '', end: '', capacity: '' });
  const [editing, setEditing] = useState<Record<string, { name: string; capacity: string }>>({});
  const add = useMutation({ mutationFn: () => api(`/management/events/${eventId}/days`, { method: 'POST', body: JSON.stringify({ date: form.date, name: form.name || undefined, startAt: iso(form.start), endAt: iso(form.end), capacity: form.capacity ? Number(form.capacity) : undefined }) }), onSuccess: () => { toast.success('Jornada agregada. Asigna qué entradas la cubren.'); setForm({ date: '', name: '', start: '', end: '', capacity: '' }); onChanged(); }, onError: e => toast.error(errorText(e)) });
  const update = useMutation({ mutationFn: (data: { id: string; body: Record<string, unknown> }) => api(`/management/events/${eventId}/days/${data.id}`, { method: 'PATCH', body: JSON.stringify(data.body) }), onSuccess: () => { toast.success('Jornada actualizada.'); onChanged(); }, onError: e => toast.error(errorText(e)) });
  function submit(event: FormEvent) {
    event.preventDefault();
    if (!form.date || !form.start || !form.end) return toast.error('Completa fecha, inicio y fin de la jornada.');
    if (new Date(form.end) <= new Date(form.start)) return toast.error('La jornada debe terminar después de empezar.');
    add.mutate();
  }
  return <div className="ds-stack">
    <section className="s2-panel">
      <div className="ds-card-head"><div><h2 style={{ margin: 0 }}>Jornadas del evento</h2><small className="ds-muted">Un único evento con su branding, negocios y personal. Cada jornada controla su aforo y su acceso.</small></div><Pill tone="violet">{days.filter(d => d.status === 'ACTIVO').length} activas</Pill></div>
      <div className="day-strip">{days.map(day => {
        const use = usage.find(u => u.id === day.id);
        const edit = editing[day.id];
        return <article key={day.id} className="day-chip">
          <small>{dayLabel(day.day_date)}</small><b>{day.name || 'Jornada'}</b>
          <small>{dateTimeShort(day.start_at)} → {dateTimeShort(day.end_at)}</small>
          {use && <><Meter value={use.confirmed + use.reserved} max={use.capacity} tone={use.available === 0 ? 'danger' : use.available < use.capacity * 0.1 ? 'warning' : undefined} /><small>{use.confirmed} confirmadas · {use.reserved} reservadas · {use.available} libres de {use.capacity}{day.capacity ? '' : ' (aforo general)'}</small></>}
          {day.status !== 'ACTIVO' && <Pill tone="danger">Cancelada</Pill>}
          {edit ? <div className="ds-stack" style={{ gap: 8, marginTop: 8 }}><input className="ds-input" style={{ padding: '8px 10px' }} placeholder="Nombre" value={edit.name} onChange={e => setEditing({ ...editing, [day.id]: { ...edit, name: e.target.value } })} aria-label="Nombre de la jornada" /><input className="ds-input" style={{ padding: '8px 10px' }} inputMode="numeric" placeholder={`Aforo (general: ${maxCapacity})`} value={edit.capacity} onChange={e => setEditing({ ...editing, [day.id]: { ...edit, capacity: e.target.value.replace(/\D/g, '') } })} aria-label="Aforo de la jornada" /><div className="s2-row-actions"><Button size="sm" busy={update.isPending} onClick={() => { update.mutate({ id: day.id, body: { name: edit.name, capacity: edit.capacity ? Number(edit.capacity) : null } }); setEditing((current) => without(current, day.id)); }}>Guardar</Button><Button size="sm" variant="ghost" onClick={() => setEditing((current) => without(current, day.id))}>Cancelar</Button></div></div>
            : day.status === 'ACTIVO' && <div className="s2-row-actions" style={{ marginTop: 8 }}><Button size="sm" variant="ghost" onClick={() => setEditing({ ...editing, [day.id]: { name: day.name || '', capacity: day.capacity ? String(day.capacity) : '' } })}>Editar</Button>{days.length > 1 && <Button size="sm" variant="ghost" onClick={async () => { if (await confirm({ title: 'Cancelar jornada', description: 'Solo es posible si no tiene entradas vendidas o reservadas.', confirmLabel: 'Cancelar jornada', tone: 'danger' })) update.mutate({ id: day.id, body: { status: 'CANCELADO' } }); }}>Cancelar</Button>}</div>}
        </article>;
      })}</div>
    </section>
    <section className="s2-panel">
      <div className="ds-row"><CalendarPlus aria-hidden /><h2 style={{ margin: 0 }}>Agregar jornada</h2></div>
      <p>El inicio y fin del evento se recalculan con sus jornadas. Las entradas ya vendidas no cambian de cobertura.</p>
      <form className="s2-form-grid" onSubmit={submit} noValidate>
        <Field label="Fecha" type="date" required min={zonedInput(new Date()).slice(0, 10)} hint="No se pueden agregar jornadas en fechas pasadas." value={form.date} onChange={e => setForm({ ...form, date: e.target.value, start: form.start || (e.target.value ? `${e.target.value}T18:00` : ''), end: form.end || (e.target.value ? `${e.target.value}T23:59` : '') })} />
        <Field label="Nombre (opcional)" placeholder="Día 2 — Festival" value={form.name} onChange={e => setForm({ ...form, name: e.target.value })} />
        <Field label="Inicio" type="datetime-local" required min={zonedInput(new Date())} value={form.start} onChange={e => setForm({ ...form, start: e.target.value })} hint="Hora de Bolivia, 24 h." />
        <Field label="Fin" type="datetime-local" required min={form.start || zonedInput(new Date())} value={form.end} onChange={e => setForm({ ...form, end: e.target.value })} hint="Si termina pasada la medianoche, usa la fecha del día siguiente (máx. 48 h)." />
        <Field label="Aforo del día (opcional)" inputMode="numeric" value={form.capacity} onChange={e => setForm({ ...form, capacity: e.target.value.replace(/\D/g, '') })} hint={`Vacío usa el aforo general (${maxCapacity}).`} />
        <div className="s2-wide"><Button type="submit" busy={add.isPending}>Agregar jornada</Button></div>
      </form>
    </section>
  </div>;
}

/** Selector de cobertura para un tipo de entrada: días concretos o pase completo. */
export function DayCoverage({ days, value, onChange, locked }: { days: WorkspaceDay[]; value: string[]; onChange: (ids: string[]) => void; locked?: boolean }) {
  const active = days.filter(d => d.status === 'ACTIVO');
  if (active.length < 2) return null;
  const full = value.length === 0 || value.length === active.length;
  return <fieldset className="s2-field s2-wide" disabled={locked}><span>Días que cubre esta entrada {locked && '(bloqueado: ya hay ventas)'}</span><div className="s2-checks">
    <label><input type="checkbox" checked={full} onChange={() => onChange(full ? [active[0].id] : [])} /> Pase completo</label>
    {active.map(day => <label key={day.id}><input type="checkbox" checked={full || value.includes(day.id)} onChange={e => { const base = full ? active.map(d => d.id) : value; const next = e.target.checked ? [...new Set([...base, day.id])] : base.filter(id => id !== day.id); onChange(next.length === active.length ? [] : next.length ? next : base); }} /> {day.name || dayLabel(day.day_date)}</label>)}
  </div></fieldset>;
}

export function DayTags({ days, ids }: { days: WorkspaceDay[]; ids: string[] }) {
  const active = days.filter(d => d.status === 'ACTIVO');
  if (active.length < 2) return null;
  if (ids.length >= active.length) return <span className="day-tags"><span className="day-tag full">Pase completo</span></span>;
  return <span className="day-tags">{active.filter(d => ids.includes(d.id)).map(d => <span className="day-tag" key={d.id}>{d.name || dayLabel(d.day_date)}</span>)}</span>;
}

/* ---------- Vencimiento de puntos ---------- */
export function PointsExpiryPanel({ eventId, endAt, expireAt, isDefault, onChanged }: { eventId: string; endAt: string; expireAt: string; isDefault: boolean; onChanged: () => void }) {
  const [value, setValue] = useState(local(expireAt));
  const confirm = useConfirm();
  const passed = new Date(expireAt) <= new Date();
  const save = useMutation({ mutationFn: (date: string) => api(`/management/events/${eventId}`, { method: 'PATCH', body: JSON.stringify({ pointsExpireAt: date }) }), onSuccess: () => { toast.success('Vencimiento de puntos actualizado y auditado.'); onChanged(); }, onError: e => toast.error(errorText(e)) });
  const expire = useMutation({ mutationFn: () => api<{ wallets: number; points: string }>(`/management/events/${eventId}/wallet/expire`, { method: 'POST' }), onSuccess: r => { toast.success(`Vencimiento procesado: ${r.wallets} billeteras, ${pts(r.points)}.`); onChanged(); }, onError: e => toast.error(errorText(e)) });
  return <section className="s2-panel">
    <div className="ds-card-head"><div className="ds-row"><Hourglass aria-hidden /><h2 style={{ margin: 0 }}>Vencimiento de puntos</h2></div>{isDefault ? <Pill tone="info">Por defecto: fin + 30 días</Pill> : <Pill tone="violet">Fecha personalizada</Pill>}</div>
    <p>Los asistentes ven esta fecha en su billetera. Hasta esa fecha pueden gastar sus puntos o pedir la devolución del saldo en efectivo. Al llegar, el saldo que quede vence solo y queda anotado en el historial de cada billetera. No puede ser antes del fin del evento ({longDate(endAt)}).</p>
    <div className="s2-line"><Field label="Los puntos vencen el" type="datetime-local" min={local(endAt)} value={value} onChange={e => setValue(e.target.value)} disabled={passed} /><Button busy={save.isPending} disabled={passed || !value || new Date(value) < new Date(endAt)} onClick={() => save.mutate(iso(value))}>Guardar fecha</Button><Button variant="ghost" disabled={passed} onClick={() => setValue(local(new Date(new Date(endAt).getTime() + 30 * 86_400_000).toISOString()))}>Restablecer a +30 días</Button></div>
    {passed && <div className="ds-stack" style={{ marginTop: 14 }}><Callout tone="warning" title="La fecha de vencimiento ya pasó">Ya no puede modificarse. El proceso automático vence los saldos cada pocos minutos; puedes ejecutarlo ahora.</Callout><Button variant="secondary" busy={expire.isPending} onClick={async () => { if (await confirm({ title: 'Procesar vencimiento', description: 'Vence el saldo restante de cada billetera del evento y lo registra en su historial. Si ya se procesó, no se repite.', confirmLabel: 'Procesar' })) expire.mutate(); }}>Procesar vencimiento ahora</Button></div>}
  </section>;
}

/* ---------- Personal del evento ---------- */
type Assignment = { id: string; role: string; scope?: string; status: string; can_pay_settlements?: boolean; active_from?: string | null; active_until?: string | null; coverage?: { dayIds: string[]; custom: boolean }; operation?: OperationInfo; users: { id: string; first_name: string; last_name: string; email: string } };
const STATE_TEXT: Record<string, [string, 'success' | 'warning' | 'neutral' | 'info']> = { ACTIVE: ['En horario', 'success'], UPCOMING: ['Próxima', 'warning'], ENDED: ['Terminó', 'neutral'], ALWAYS: ['Sin horario', 'info'] };

/** Horario efectivo de una persona: estado, días cubiertos y ventanas (automáticas o personalizadas). */
function ScheduleCell({ assignment, days }: { assignment: Assignment; days: WorkspaceDay[] }) {
  const op = assignment.operation;
  if (!op || op.state === 'ALWAYS') return <small className="ds-muted">Sin horario: prepara antes y liquida después</small>;
  const [label, tone] = STATE_TEXT[op.state];
  const covered = assignment.coverage?.dayIds.length ? days.filter(d => assignment.coverage!.dayIds.includes(d.id)).map(d => d.name || dayLabel(d.day_date)).join(', ') : 'Todo el evento';
  return <div className="schedule-cell"><Pill tone={tone}>{label}</Pill><small>{covered} · {assignment.coverage?.custom ? 'personalizado' : 'automático'}</small>{op.windows.slice(0, 3).map(w => <small key={`${w.dayId}-${w.from}`} className="ds-mono">{timeRange(w.from, w.until)}</small>)}{op.windows.length > 3 && <small>+{op.windows.length - 3} jornadas</small>}</div>;
}

/** Edición del horario: cobertura (todo el evento o días) y ventana automática según el rol o personalizada. */
function ScheduleEditor({ eventId, assignment, days, onDone }: { eventId: string; assignment: Assignment; days: WorkspaceDay[]; onDone: () => void }) {
  const save = useStaffWindow(eventId);
  const active = days.filter(d => d.status === 'ACTIVO');
  const [dayIds, setDayIds] = useState<string[]>(assignment.coverage?.dayIds ?? []);
  const [custom, setCustom] = useState(!!assignment.coverage?.custom);
  const [from, setFrom] = useState(assignment.active_from ? local(assignment.active_from) : '');
  const [until, setUntil] = useState(assignment.active_until ? local(assignment.active_until) : '');
  async function submit(event: FormEvent) {
    event.preventDefault();
    if (custom && (!from || !until)) return toast.error('Indica desde y hasta cuándo puede operar.');
    try { await save.mutateAsync({ assignmentId: assignment.id, activeFrom: custom ? iso(from) : null, activeUntil: custom ? iso(until) : null, dayIds }); toast.success('Horario actualizado.'); onDone(); }
    catch (error) { toast.error(errorText(error)); }
  }
  const all = dayIds.length === 0;
  return <form className="schedule-editor" onSubmit={event => void submit(event)} noValidate>
    {active.length > 1 && <fieldset className="s2-field"><span>Jornadas que cubre</span><div className="s2-checks">
      <label><input type="checkbox" checked={all} onChange={() => setDayIds(all ? [active[0].id] : [])} /> Todo el evento</label>
      {active.map(day => <label key={day.id}><input type="checkbox" checked={all || dayIds.includes(day.id)} onChange={e => { const base = all ? active.map(d => d.id) : dayIds; const next = e.target.checked ? [...new Set([...base, day.id])] : base.filter(id => id !== day.id); setDayIds(next.length === active.length ? [] : next.length ? next : base); }} /> {day.name || dayLabel(day.day_date)}</label>)}
    </div></fieldset>}
    <fieldset className="s2-field"><span>Horario</span><div className="s2-checks">
      <label><input type="radio" name={`mode-${assignment.id}`} checked={!custom} onChange={() => setCustom(false)} /> Automático según el rol</label>
      <label><input type="radio" name={`mode-${assignment.id}`} checked={custom} onChange={() => setCustom(true)} /> Personalizado</label>
    </div></fieldset>
    {custom && <div className="s2-line"><Field label="Desde" type="datetime-local" value={from} onChange={e => setFrom(e.target.value)} /><Field label="Hasta" type="datetime-local" value={until} onChange={e => setUntil(e.target.value)} /></div>}
    <p className="ds-muted ds-small" style={{ margin: 0 }}>Automático: manillas 3 h antes de cada jornada; puerta, recargas y ayudantes 1 h antes; devoluciones desde el inicio. Todos terminan 1 h después (devoluciones 2 h). Horas de Bolivia.</p>
    <div className="s2-row-actions"><Button size="sm" type="submit" busy={save.isPending}>Guardar horario</Button><Button size="sm" variant="ghost" onClick={onDone}>Cancelar</Button></div>
  </form>;
}

export function StaffPanel({ eventId, assignments, businesses, days, onChanged }: { eventId: string; assignments: Assignment[]; businesses: { id: string; name: string }[]; days: WorkspaceDay[]; onChanged: () => void }) {
  const permission = useSettlementPermission(eventId);
  const confirm = useConfirm();
  const [editing, setEditing] = useState('');
  const end = useMutation({ mutationFn: (id: string) => api(`/management/events/${eventId}/staff/${id}`, { method: 'DELETE' }), onSuccess: () => { toast.success('Asignación finalizada; su historial permanece.'); onChanged(); }, onError: e => toast.error(errorText(e)) });
  const active = assignments.filter(a => a.status === 'ACTIVA' && a.role !== 'HELPER');
  return <div className="ds-stack">
    <section className="s2-panel"><div className="ds-card-head"><div className="ds-row"><Users aria-hidden /><h2 style={{ margin: 0 }}>Invitar al evento</h2></div></div><StaffInviteForm fixedEventId={eventId} businesses={businesses} /></section>
    <section className="s2-panel"><h2>Personal activo</h2>{!active.length ? <EmptyState icon={Users} title="Sin personal asignado" description="Invita trabajadores o asigna cuentas existentes con el buscador." /> : <div className="ds-table-wrap"><table className="ds-table"><thead><tr><th>Persona</th><th>Rol</th><th>Horario operativo</th><th>Pago a negocios</th><th></th></tr></thead><tbody>{active.map(a => <tr key={a.id}><td><b>{a.users.first_name} {a.users.last_name}</b><small>{a.users.email}</small></td><td>{roleLabel(a.role, a.scope)}</td><td>{editing === a.id ? <ScheduleEditor eventId={eventId} assignment={a} days={days} onDone={() => { setEditing(''); onChanged(); }} /> : <ScheduleCell assignment={a} days={days} />}</td><td>{a.role === 'REFUND_OPERATOR' ? <label className="s2-check"><input type="checkbox" checked={!!a.can_pay_settlements} disabled={permission.isPending} onChange={e => permission.mutateAsync({ assignmentId: a.id, allowed: e.target.checked }).then(() => { toast.success(e.target.checked ? 'Autorizado a entregar liquidaciones.' : 'Autorización revocada.'); onChanged(); }).catch(err => toast.error(errorText(err)))} /> Autorizado</label> : <small className="ds-muted">No aplica</small>}</td><td><div className="s2-row-actions">{['SUPERVISOR', 'RECARGADOR', 'REFUND_OPERATOR'].includes(a.role) && editing !== a.id && <Button size="sm" variant="secondary" onClick={() => setEditing(a.id)}>Horario</Button>}{['SUPERVISOR', 'RECARGADOR', 'REFUND_OPERATOR', 'BUSINESS_USER'].includes(a.role) && <Button size="sm" variant="ghost" onClick={async () => { if (await confirm({ title: 'Finalizar asignación', description: `${a.users.first_name} dejará de operar en este evento. El historial se conserva.`, confirmLabel: 'Finalizar', tone: 'danger' })) end.mutate(a.id); }}>Finalizar</Button>}</div></td></tr>)}</tbody></table></div>}</section>
    <section className="s2-panel"><h2>Invitaciones del evento</h2><InvitationsTable eventId={eventId} /></section>
  </div>;
}

/* ---------- Negocios del evento ---------- */
type EventBusiness = { businesses: { id: string; name: string; business_memberships: { users: { id: string; first_name: string; last_name: string; email: string } }[]; stores: { id: string; name: string; event_stores: { is_active: boolean }[] }[] } };
export function BusinessesPanel({ eventId, catalog, onChanged }: { eventId: string; catalog: { id: string; name: string }[]; onChanged: () => void }) {
  const q = useQueryClient();
  const list = useQuery({ queryKey: ['management', 'event-businesses', eventId], queryFn: () => api<EventBusiness[]>(`/management/events/${eventId}/businesses`) });
  const [businessId, setBusinessId] = useState('');
  const [name, setName] = useState('');
  const refresh = () => { void q.invalidateQueries({ queryKey: ['management'] }); onChanged(); };
  const link = useMutation({ mutationFn: (id: string) => api(`/management/events/${eventId}/businesses`, { method: 'POST', body: JSON.stringify({ businessId: id }) }), onSuccess: () => { toast.success('Negocio asociado al evento.'); setBusinessId(''); refresh(); }, onError: e => toast.error(errorText(e)) });
  const create = useMutation({ mutationFn: () => api<{ id: string; name: string }>('/management/businesses', { method: 'POST', body: JSON.stringify({ name }) }), onSuccess: row => { setName(''); link.mutate(row.id); }, onError: e => toast.error(errorText(e)) });
  const linked = new Set((list.data ?? []).map(b => b.businesses.id));
  return <div className="ds-stack">
    <section className="s2-panel"><div className="ds-card-head"><div className="ds-row"><Store aria-hidden /><h2 style={{ margin: 0 }}>Negocios participantes</h2></div></div>
      <Callout tone="info">Administración asocia negocios e invita a su representante. Tiendas, productos, stock y ayudantes los gestiona cada negocio.</Callout>
      {list.isLoading ? <Skeleton height={120} /> : !list.data?.length ? <EmptyState icon={Store} title="Sin negocios en este evento" /> : <div className="ds-table-wrap" style={{ marginTop: 16 }}><table className="ds-table"><thead><tr><th>Negocio</th><th>Representantes</th><th>Tiendas</th></tr></thead><tbody>{list.data.map(row => <tr key={row.businesses.id}><td><b>{row.businesses.name}</b></td><td>{row.businesses.business_memberships.length ? row.businesses.business_memberships.map(m => <small key={m.users.id}>{m.users.first_name} {m.users.last_name} · {m.users.email}</small>) : <Pill tone="warning">Sin representante</Pill>}</td><td>{row.businesses.stores.length ? row.businesses.stores.map(s => <small key={s.id}>{s.name}{s.event_stores[0]?.is_active ? '' : ' (inactiva)'}</small>) : <small className="ds-muted">Aún sin tiendas</small>}</td></tr>)}</tbody></table></div>}
    </section>
    <section className="s2-panel ds-grid ds-grid-2">
      <div className="ds-stack"><h3 style={{ margin: 0 }}>Asociar negocio existente</h3><SelectField label="Negocio" value={businessId} onChange={e => setBusinessId(e.target.value)}><option value="">Selecciona</option>{catalog.filter(b => !linked.has(b.id)).map(b => <option key={b.id} value={b.id}>{b.name}</option>)}</SelectField><Button variant="secondary" disabled={!businessId} busy={link.isPending} onClick={() => link.mutate(businessId)}>Asociar al evento</Button></div>
      <div className="ds-stack"><h3 style={{ margin: 0 }}>Registrar negocio nuevo</h3><Field label="Nombre comercial" value={name} onChange={e => setName(e.target.value)} placeholder="Urban Burger" /><Button disabled={name.trim().length < 2} busy={create.isPending} onClick={() => create.mutate()}>Crear y asociar</Button><small className="ds-muted">Luego invita a su representante desde Personal (rol “Representante de negocio”).</small></div>
    </section>
  </div>;
}

/* ---------- Reporte integral ---------- */
function csv(rows: (string | number | null | undefined)[][]) {
  return rows.map(r => r.map(v => { const s = String(v ?? ''); return /[",;\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s; }).join(';')).join('\r\n');
}
function exportReport(report: EventReport) {
  const r = report;
  const sections: (string | number | null | undefined)[][] = [
    ['QPass · Reporte de evento', r.event.name], ['Generado', new Date(r.generatedAt).toLocaleString('es-BO', { dateStyle: 'medium', timeStyle: 'short', hourCycle: 'h23', timeZone: 'America/La_Paz' })], [],
    ['AFORO POR JORNADA'], ['Jornada', 'Fecha', 'Aforo', 'Confirmadas', 'Reservadas', 'Libres'], ...r.capacity.days.map(d => [d.name || '', d.date, d.capacity, d.confirmed, d.reserved, d.available]), [],
    ['ENTRADAS POR TIPO'], ['Tipo', 'Precio Bs', 'Cupo', 'Vendidas', 'Ingresos Bs', 'Días'], ...r.ticketTypes.map(t => [t.name, t.price, t.quota, t.sold, t.revenue, t.days]), [],
    ['ACCESOS'], ['Jornada', 'Entradas', 'Salidas', 'Rechazos', 'Dentro ahora'], ...r.access.map(a => [a.label, a.entries, a.exits, a.denied, a.inside]), [],
    ['BILLETERAS'], ['Recargas pts', r.wallet.recharges], ['Compras pts', r.wallet.purchases], ['Devoluciones pts', r.wallet.refunds], ['Ajustes pts', r.wallet.adjustments], ['Vencido pts', r.wallet.expired], ['Saldo vigente pts', r.wallet.outstanding], [],
    ['VENTAS POR NEGOCIO'], ['Negocio', 'Ventas', 'Total pts'], ...r.sales.byBusiness.map(b => [b.name, b.count, b.total]), [],
    ['INVENTARIO'], ['Negocio', 'Tienda', 'Producto', 'Stock', 'Umbral', 'Estado'], ...r.inventory.map(i => [i.business, i.store, i.product, i.stock, i.threshold, STATUS_LABEL[i.status]]), [],
    ['CAJAS'], ['Operador', 'Estado', 'Esperado Bs', 'Declarado Bs', 'Diferencia Bs'], ...r.cash.map(c => [c.operator, STATUS_LABEL[c.status], c.expected_amount, c.declared_amount, c.difference]), [],
    ['LIQUIDACIONES'], ['Código', 'Negocio', 'Estado', 'Ventas', 'Puntos', 'Neto Bs'], ...r.settlements.map(s => [s.code, s.businesses.name, STATUS_LABEL[s.status], s.sales_count, s.gross_points, s.net_payable]),
  ];
  // BOM UTF-8 y separador ';' para que Excel en español abra acentos y columnas correctamente.
  const blob = new Blob(['﻿' + csv(sections)], { type: 'text/csv;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a'); a.href = url; a.download = `reporte-${r.event.name.toLowerCase().replace(/[^a-z0-9]+/g, '-')}.csv`; a.click();
  setTimeout(() => URL.revokeObjectURL(url), 30_000);
}

export function EventReportPanel({ eventId }: { eventId: string }) {
  const report = useEventReport(eventId);
  if (report.isLoading) return <div className="ds-grid ds-grid-4">{Array.from({ length: 8 }, (_, i) => <Skeleton key={i} height={110} />)}</div>;
  if (report.isError || !report.data) return <State type="error">No se pudo generar el reporte.</State>;
  const r = report.data;
  const ticketsRevenue = r.ticketTypes.reduce((s, t) => s + Number(t.revenue), 0);
  return <div className="ds-stack report">
    <div className="ds-between no-print"><div><h2 style={{ margin: 0 }}>Reporte integral</h2><small className="ds-muted">Generado {dateTimeShort(r.generatedAt)} · datos reales del evento</small></div><div className="ds-row"><Button variant="secondary" onClick={() => exportReport(r)}><Download size={16} aria-hidden />Exportar a Excel (CSV)</Button><Button variant="ghost" onClick={() => window.print()}><Printer size={16} aria-hidden />Imprimir / PDF</Button></div></div>
    <div className="ds-grid ds-grid-4">
      <Stat icon={CalendarClock} label="Entradas confirmadas" value={r.capacity.confirmed} foot={`${r.capacity.reserved} reservadas · ${bob(ticketsRevenue)}`} tone="success" />
      <Stat icon={BarChart3} label="Recargas" value={pts(r.wallet.recharges)} foot={`${r.wallet.rechargeCount} operaciones`} tone="accent" />
      <Stat icon={BarChart3} label="Ventas de negocios" value={pts(r.sales.total)} foot={`${r.wallet.purchaseCount} compras`} />
      <Stat icon={BarChart3} label="Saldo vigente" value={pts(r.wallet.outstanding)} foot={`${r.wallet.walletsWithBalance} billeteras con saldo · ${pts(r.wallet.expired)} vencido`} tone="info" />
    </div>
    <div className="ds-grid ds-grid-2">
      <section className="s2-panel"><h2>Aforo y accesos por jornada</h2><div className="ds-table-wrap"><table className="ds-table"><thead><tr><th>Jornada</th><th className="num">Ocupación</th><th className="num">Entradas</th><th className="num">Salidas</th><th className="num">Rechazos</th><th className="num">Dentro</th></tr></thead><tbody>{r.capacity.days.map(d => { const a = r.access.find(x => x.dayId === d.id); return <tr key={d.id}><td><b>{d.name || dayLabel(d.date)}</b><small>{dayLabel(d.date)}</small></td><td className="num">{d.confirmed + d.reserved}/{d.capacity}</td><td className="num">{a?.entries ?? 0}</td><td className="num">{a?.exits ?? 0}</td><td className="num">{a?.denied ?? 0}</td><td className="num">{a?.inside ?? 0}</td></tr>; })}</tbody></table></div></section>
      <section className="s2-panel"><h2>Entradas por tipo</h2><div className="ds-table-wrap"><table className="ds-table"><thead><tr><th>Tipo</th><th className="num">Vendidas</th><th className="num">Cupo</th><th className="num">Ingresos</th></tr></thead><tbody>{r.ticketTypes.map(t => <tr key={t.id}><td><b>{t.name}</b><small>{t.days > 1 ? `${t.days} jornadas` : '1 jornada'} · {bob(t.price)}</small></td><td className="num">{t.sold}</td><td className="num">{t.quota ?? '—'}</td><td className="num">{bob(t.revenue)}</td></tr>)}</tbody></table></div></section>
      <section className="s2-panel"><h2>Billeteras del evento</h2><div className="s2-table">{[['Recargas', r.wallet.recharges], ['Compras', `−${r.wallet.purchases}`], ['Devoluciones', `−${r.wallet.refunds}`], ['Ajustes', r.wallet.adjustments], ['Vencido', `−${r.wallet.expired}`], ['Saldo vigente', r.wallet.outstanding]].map(([label, value]) => <div key={label}><span>{label}</span><b>{pts(String(value).replace('−', '-'))}</b></div>)}</div>{!!r.wallet.operators.length && <><h3 style={{ fontSize: 14 }}>Por operador</h3><div className="s2-table">{r.wallet.operators.map(o => <div key={`${o.name}:${o.type}`}><span>{o.name}<small>{o.type === 'RECARGA' ? 'Recargas' : 'Devoluciones'} · {o.count}</small></span><b>{bob(o.total)}</b></div>)}</div></>}</section>
      <section className="s2-panel"><h2>Ventas por negocio</h2>{!r.sales.byBusiness.length ? <EmptyState icon={Store} title="Sin negocios" /> : <div className="s2-table">{r.sales.byBusiness.map(b => <div key={b.business_id}><span><b>{b.name}</b><small>{b.count} ventas</small></span><b>{pts(b.total)}</b></div>)}</div>}{!!r.sales.topProducts.length && <><h3 style={{ fontSize: 14 }}>Productos más vendidos</h3><div className="s2-table">{r.sales.topProducts.slice(0, 6).map(p => <div key={`${p.business}:${p.product}`}><span>{p.product}<small>{p.business} · {p.quantity} uds</small></span><b>{pts(p.total)}</b></div>)}</div></>}</section>
      <section className="s2-panel"><h2>Inventario con alerta</h2>{!r.inventory.filter(i => i.status !== 'DISPONIBLE').length ? <Callout tone="success">Sin productos agotados ni con stock bajo.</Callout> : <div className="s2-table">{r.inventory.filter(i => i.status !== 'DISPONIBLE').map(i => <div key={`${i.store}:${i.product}`}><span><b>{i.product}</b><small>{i.business} · {i.store} · quedan {i.stock}</small></span><Pill tone={STATUS_TONE[i.status]}>{STATUS_LABEL[i.status]}</Pill></div>)}</div>}</section>
      <section className="s2-panel"><div className="ds-card-head"><h2 style={{ margin: 0 }}>Cajas y liquidaciones</h2><span className="ds-row no-print"><Link className="s2-text" to={`/admin/cash?eventId=${eventId}`}>Cajas →</Link><Link className="s2-text" to={`/admin/settlements?eventId=${eventId}`}>Liquidaciones →</Link></span></div>
        <div className="s2-table">{r.cash.map(c => <div key={c.id}><span>{c.operator}<small>Esperado {bob(c.expected_amount || 0)} · declarado {c.declared_amount ? bob(c.declared_amount) : '—'}</small></span><Pill tone={STATUS_TONE[c.status]}>{STATUS_LABEL[c.status]}</Pill></div>)}{r.settlements.map(s => <div key={s.id}><span><span className="ds-mono">{s.code}</span> {s.businesses.name}<small>{s.sales_count} ventas · {pts(s.gross_points)}</small></span><span className="ds-row"><b>{bob(s.net_payable)}</b><Pill tone={STATUS_TONE[s.status]}>{STATUS_LABEL[s.status]}</Pill></span></div>)}{!r.cash.length && !r.settlements.length && <p className="ds-muted">Aún no hay cajas ni liquidaciones.</p>}</div></section>
    </div>
  </div>;
}
