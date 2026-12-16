import { useMemo, useState, type FormEvent } from 'react';
import { useSearchParams } from 'react-router-dom';
import { useInfiniteQuery, useQuery } from '@tanstack/react-query';
import { BadgeDollarSign, Landmark, MailPlus, ScrollText, Send, ShieldCheck, Users, Vault } from 'lucide-react';
import { toast } from 'sonner';
import AppShell from '../components/AppShell';
import { api } from '../api/client';
import { useCurrentUser } from '../api/queries';
import { auditLabel, bob, dateTimeShort, downloadFile, errorText, pts, roleLabel, shortDate, STATUS_LABEL, STATUS_TONE, useCashSessions, useInviteStaff, useMailStatus, usePayableSettlements, usePaySettlement, useResendInvitation, useReviewCash, useReviewSettlement, useRevokeInvitation, useSettlements, useStaffInvitations, useAdjustSettlement, type PayableSettlement, type Settlement } from '../api/ops';
import { Button, Callout, EmptyState, Field, PageHeader, Pill, SelectField, Skeleton, Stat, State, TextAreaField } from '../components/ui';
import { StaffTeam } from './AdminHub';
import { useConfirm } from '../components/confirm';

type EventOption = { id: string; name: string; status: string };
const useEventOptions = () => useQuery({ queryKey: ['management', 'events', 'options'], queryFn: () => api<EventOption[]>('/management/events') });

function EventFilter({ value, onChange, label = 'Evento' }: { value: string; onChange: (v: string) => void; label?: string }) {
  const events = useEventOptions();
  return <SelectField label={label} value={value} onChange={e => onChange(e.target.value)}><option value="">Todos los eventos</option>{events.data?.map(event => <option key={event.id} value={event.id}>{event.name}</option>)}</SelectField>;
}

/* ---------- Liquidaciones (administración) ---------- */
/** Ajuste autorizado antes de aprobar: monto en Bs (negativo descuenta) y motivo obligatorio; el neto se recalcula en el servidor. */
function AdjustForm({ row }: { row: Settlement }) {
  const adjust = useAdjustSettlement();
  const [open, setOpen] = useState(false);
  const [amount, setAmount] = useState(Number(row.adjustments_amount) ? String(Number(row.adjustments_amount)) : '');
  const [reason, setReason] = useState(row.adjustments_reason ?? '');
  if (!open) return <Button size="sm" variant="ghost" onClick={() => setOpen(true)}>{Number(row.adjustments_amount) ? 'Cambiar ajuste' : 'Ajustar'}</Button>;
  async function save() {
    if (!/^-?\d{1,7}(\.\d{1,2})?$/.test(amount.trim())) return toast.error('Monto inválido: usa por ejemplo -25 o 10.50.');
    if (reason.trim().length < 10) return toast.error('Explica el ajuste en al menos 10 caracteres.');
    try { await adjust.mutateAsync({ id: row.id, amount: amount.trim(), reason: reason.trim() }); toast.success('Ajuste aplicado: el neto se recalculó.'); setOpen(false); }
    catch (error) { toast.error(errorText(error)); }
  }
  return <div className="ds-stack settlement-adjust">
    <input className="ds-input" inputMode="decimal" placeholder="Monto Bs (ej. -25)" value={amount} onChange={e => setAmount(e.target.value)} aria-label={`Ajuste para ${row.code}`} />
    <input className="ds-input" placeholder="Motivo del ajuste" value={reason} onChange={e => setReason(e.target.value)} aria-label={`Motivo del ajuste de ${row.code}`} />
    <div className="s2-row-actions"><Button size="sm" variant="secondary" busy={adjust.isPending} onClick={() => void save()}>Aplicar</Button><Button size="sm" variant="ghost" onClick={() => setOpen(false)}>Cancelar</Button></div>
  </div>;
}

export function AdminSettlements() {
  const [params, setParams] = useSearchParams();
  const status = params.get('status') || '';
  const eventId = params.get('eventId') || '';
  const settlements = useSettlements({ eventId, status });
  const review = useReviewSettlement();
  const confirm = useConfirm();
  const [reasons, setReasons] = useState<Record<string, string>>({});
  const set = (key: string, value: string) => { const next = new URLSearchParams(params); if (value) next.set(key, value); else next.delete(key); setParams(next); };
  const totals = useMemo(() => (settlements.data ?? []).reduce((acc, row) => { acc[row.status] = (acc[row.status] ?? 0) + Number(row.net_payable); return acc; }, {} as Record<string, number>), [settlements.data]);
  async function decide(id: string, code: string, decision: 'APPROVE' | 'REJECT') {
    if (decision === 'REJECT' && (reasons[id]?.trim().length ?? 0) < 5) return toast.error('Indica el motivo de la observación (mínimo 5 caracteres).');
    if (!await confirm({ title: decision === 'APPROVE' ? `Aprobar ${code}` : `Observar ${code}`, description: decision === 'APPROVE' ? 'Quedará lista para que personal autorizado entregue el dinero.' : 'El negocio verá el motivo y podrá solicitar una nueva liquidación.', confirmLabel: decision === 'APPROVE' ? 'Aprobar' : 'Observar', tone: decision === 'APPROVE' ? 'primary' : 'danger' })) return;
    try { await review.mutateAsync({ id, decision, reason: reasons[id] }); toast.success(decision === 'APPROVE' ? 'Liquidación aprobada.' : 'Liquidación observada.'); }
    catch (error) { toast.error(errorText(error)); }
  }
  return <AppShell><div className="s2-page ds-stack">
    <PageHeader eyebrow="FINANZAS / LIQUIDACIONES" title="Liquidaciones de negocios" description="Calculadas con las ventas registradas (nunca con saldos de usuarios). Aprueba, observa y controla que nada se pague dos veces." />
    <div className="ds-grid ds-grid-4">
      <Stat icon={Landmark} label="Pendientes de revisión" value={bob(totals.PENDING ?? 0)} tone="warning" />
      <Stat icon={Landmark} label="Aprobadas por pagar" value={bob(totals.APPROVED ?? 0)} tone="info" href="/settlements/pay" />
      <Stat icon={Landmark} label="Pagadas" value={bob(totals.PAID ?? 0)} tone="success" />
      <Stat icon={Landmark} label="Observadas" value={bob(totals.REJECTED ?? 0)} />
    </div>
    <div className="s2-toolbar"><EventFilter value={eventId} onChange={v => set('eventId', v)} /><SelectField label="Estado" value={status} onChange={e => set('status', e.target.value)}><option value="">Todos</option>{['PENDING', 'APPROVED', 'PAID', 'REJECTED'].map(s => <option key={s} value={s}>{STATUS_LABEL[s]}</option>)}</SelectField></div>
    {settlements.isLoading ? <Skeleton height={240} /> : settlements.isError ? <State type="error">No se pudieron cargar las liquidaciones.</State> : !settlements.data?.length ? <EmptyState icon={Landmark} title="No hay liquidaciones con estos filtros" description="Los negocios las solicitan desde su panel al terminar el evento." /> : <div className="ds-table-wrap"><table className="ds-table"><thead><tr><th>Código</th><th>Negocio / Evento</th><th className="num">Ventas</th><th className="num">Bruto</th><th className="num">Ajustes</th><th className="num">Comisión</th><th className="num">Neto a pagar</th><th>Estado</th><th>Acciones</th></tr></thead><tbody>
      {settlements.data.map(row => <tr key={row.id}>
        <td className="ds-mono">{row.code}<small>{dateTimeShort(row.requested_at)}</small></td>
        <td><b>{row.businesses.name}</b><small>{row.events.name} · solicitó {row.requester.first_name} {row.requester.last_name}</small></td>
        <td className="num">{row.sales_count}<small>{pts(row.gross_points)}</small></td><td className="num">{bob(row.gross_amount)}</td>
        <td className="num">{Number(row.adjustments_amount) ? bob(row.adjustments_amount) : '—'}{row.adjustments_reason && <small title={row.adjustments_reason}>{row.adjustments_reason}</small>}</td>
        <td className="num">{bob(row.commission_amount)}<small>{(Number(row.commission_rate) * 100).toFixed(1)} %</small></td>
        <td className="num"><b>{bob(row.net_payable)}</b></td>
        <td><Pill tone={STATUS_TONE[row.status]}>{STATUS_LABEL[row.status]}</Pill>{row.review_reason && <small>{row.review_reason}</small>}{row.paid_at && <small>Pagó {row.payer?.first_name} {row.payer?.last_name} · {dateTimeShort(row.paid_at)}</small>}</td>
        <td>{row.status === 'PENDING' ? <div className="ds-stack" style={{ minWidth: 200 }}><input className="ds-input" style={{ padding: '8px 10px' }} placeholder="Motivo si observas" value={reasons[row.id] || ''} onChange={e => setReasons({ ...reasons, [row.id]: e.target.value })} aria-label={`Motivo para ${row.code}`} /><div className="s2-row-actions"><Button size="sm" busy={review.isPending && review.variables?.id === row.id} onClick={() => void decide(row.id, row.code, 'APPROVE')}>Aprobar</Button><Button size="sm" variant="ghost" onClick={() => void decide(row.id, row.code, 'REJECT')}>Observar</Button></div><AdjustForm row={row} /></div> : row.status === 'PAID' ? <Button size="sm" variant="secondary" onClick={() => downloadFile(`/settlements/${row.id}/receipt`, `${row.code}.pdf`).catch(e => toast.error(errorText(e)))}>Comprobante PDF</Button> : null}</td>
      </tr>)}
    </tbody></table></div>}
  </div></AppShell>;
}

/* ---------- Entrega de liquidación (admin o devoluciones autorizado) ---------- */
function PayCard({ row }: { row: PayableSettlement }) {
  const pay = usePaySettlement();
  const confirm = useConfirm();
  const [recipientId, setRecipientId] = useState(row.representatives.find(r => r.ready)?.id ?? '');
  const [verified, setVerified] = useState(false);
  const [notes, setNotes] = useState('');
  const recipient = row.representatives.find(r => r.id === recipientId);
  async function submit() {
    if (!recipient || !verified) return;
    if (!await confirm({ title: `Confirmar pago de ${bob(row.net_payable)}`, description: `Entregarás el dinero a ${recipient.name} (CI ${recipient.documentNumber}) en representación de ${row.businesses.name}. Esta operación no se puede repetir.`, confirmLabel: 'Confirmar pago' })) return;
    try {
      await pay.mutateAsync({ id: row.id, recipientUserId: recipient.id, identityVerified: true, notes: notes.trim() || undefined });
      toast.success(`Liquidación ${row.code} pagada.`);
      await downloadFile(`/settlements/${row.id}/receipt`, `${row.code}.pdf`).catch(() => undefined);
    } catch (error) { toast.error(errorText(error)); }
  }
  return <section className="s2-panel ds-stack">
    <div className="ds-between"><div><span className="ds-mono">{row.code}</span><h2 style={{ margin: '4px 0 0' }}>{row.businesses.name}</h2><small className="ds-muted">{row.events.name} · {row.sales_count} ventas · aprobada {row.reviewed_at ? dateTimeShort(row.reviewed_at) : ''}</small></div><strong className="ds-big-number">{bob(row.net_payable)}</strong></div>
    {!row.representatives.length ? <Callout tone="warning">El negocio no tiene representantes activos.</Callout> : <SelectField label="Representante que recibe" value={recipientId} onChange={e => { setRecipientId(e.target.value); setVerified(false); }}>{row.representatives.map(r => <option key={r.id} value={r.id} disabled={!r.ready}>{r.name}{r.ready ? '' : ' (sin CI o foto)'}</option>)}</SelectField>}
    {recipient && <div className="ds-person">{recipient.photoUrl ? <img src={recipient.photoUrl} alt={`Foto de ${recipient.name}`} /> : <span className="ds-avatar-fallback">{recipient.name[0]}</span>}<div><strong>{recipient.name}</strong><small>CI {recipient.documentNumber || 'no registrado'}</small><small>Compara rostro y documento físico antes de entregar.</small></div></div>}
    <TextAreaField label="Notas (opcional)" value={notes} onChange={e => setNotes(e.target.value)} maxLength={1000} />
    <label className="s2-check"><input type="checkbox" checked={verified} onChange={e => setVerified(e.target.checked)} disabled={!recipient?.ready} /> Verifiqué en persona la identidad del representante con su CI.</label>
    <Button size="lg" busy={pay.isPending} disabled={!recipient?.ready || !verified} onClick={() => void submit()}><BadgeDollarSign size={18} aria-hidden />Confirmar pago</Button>
  </section>;
}

export function SettlementPayPage() {
  const { data: session } = useCurrentUser();
  const payable = usePayableSettlements();
  const operator = session?.user.globalRole !== 'ADMIN';
  return <AppShell><div className="s2-page ds-stack">
    <PageHeader eyebrow="FINANZAS / ENTREGA" title="Entregar liquidaciones" description="Solo liquidaciones aprobadas. La identidad del representante se verifica manualmente con su CI y fotografía; el comprobante PDF se genera al confirmar." />
    {operator && <Callout tone="info" title="El pago sale de tu caja">El monto entregado se descuenta del efectivo esperado de tu turno de caja en el evento.</Callout>}
    {payable.isLoading ? <Skeleton height={260} /> : payable.isError ? <State type="error">{errorText(payable.error, 'No estás autorizado para entregar liquidaciones.')}</State> : !payable.data?.length ? <EmptyState icon={ShieldCheck} title="No hay liquidaciones por entregar" description="Cuando administración apruebe una liquidación aparecerá aquí." /> : <div className="ds-grid ds-grid-2">{payable.data.map(row => <PayCard key={row.id} row={row} />)}</div>}
  </div></AppShell>;
}

/* ---------- Cierres de caja ---------- */
export function AdminCash() {
  const [params, setParams] = useSearchParams();
  const status = params.get('status') || '';
  const eventId = params.get('eventId') || '';
  const operator = params.get('operator') || '';
  const onlyDiff = params.get('diff') === '1';
  const sessions = useCashSessions({ eventId, status });
  const review = useReviewCash();
  const [notes, setNotes] = useState<Record<string, string>>({});
  const set = (key: string, value: string) => { const next = new URLSearchParams(params); if (value) next.set(key, value); else next.delete(key); setParams(next); };
  async function decide(id: string, decision: 'CLOSE' | 'OBSERVE') {
    if (decision === 'OBSERVE' && !notes[id]?.trim()) return toast.error('Escribe la observación.');
    try { await review.mutateAsync({ id, decision, notes: notes[id] }); toast.success(decision === 'CLOSE' ? 'Caja aprobada y cerrada.' : 'Caja observada.'); }
    catch (error) { toast.error(errorText(error)); }
  }
  const all = sessions.data ?? [];
  const diff = all.filter(r => r.difference && Number(r.difference) !== 0);
  const operators = [...new Map(all.filter(r => r.operator).map(r => [r.operator!.id, `${r.operator!.first_name} ${r.operator!.last_name}`])).entries()];
  // Primero lo que necesita acción: declaradas y observadas; luego abiertas; al final las cerradas.
  const priority: Record<string, number> = { SUBMITTED: 0, REVIEWED: 1, OPEN: 2, CLOSED: 3 };
  const rows = all.filter(r => (!operator || r.operator?.id === operator) && (!onlyDiff || (r.difference && Number(r.difference) !== 0)))
    .sort((a, b) => priority[a.status] - priority[b.status] || +new Date(b.opened_at) - +new Date(a.opened_at));
  return <AppShell><div className="s2-page ds-stack">
    <PageHeader eyebrow="FINANZAS / CAJA" title="Cierres operativos de caja" description="Efectivo esperado = fondo inicial + recargas recibidas − devoluciones y pagos entregados. Cada operador declara lo que contó; aquí se aprueban o se observan las diferencias." />
    <div className="ds-grid ds-grid-3">
      <Stat icon={Vault} label="Cajas abiertas" value={all.filter(r => r.status === 'OPEN').length} tone="info" />
      <Stat icon={Vault} label="Por revisar" value={all.filter(r => ['SUBMITTED', 'REVIEWED'].includes(r.status)).length} tone="warning" />
      <Stat icon={Vault} label="Con diferencia" value={diff.length} foot={diff.length ? `Total ${bob(diff.reduce((s, r) => s + Number(r.difference), 0))}` : 'Todo cuadra'} tone={diff.length ? 'danger' : 'success'} />
    </div>
    <div className="s2-toolbar"><EventFilter value={eventId} onChange={v => set('eventId', v)} /><SelectField label="Estado" value={status} onChange={e => set('status', e.target.value)}><option value="">Todos</option>{['OPEN', 'SUBMITTED', 'REVIEWED', 'CLOSED'].map(s => <option key={s} value={s}>{STATUS_LABEL[s]}</option>)}</SelectField><SelectField label="Operador" value={operator} onChange={e => set('operator', e.target.value)}><option value="">Todos</option>{operators.map(([id, name]) => <option key={id} value={id}>{name}</option>)}</SelectField><label className="s2-check toolbar-check"><input type="checkbox" checked={onlyDiff} onChange={e => set('diff', e.target.checked ? '1' : '')} /> Solo con diferencia</label></div>
    {sessions.isLoading ? <Skeleton height={240} /> : !rows.length ? <EmptyState icon={Vault} title="Sin cajas con estos filtros" description="Las cajas se abren automáticamente con la primera recarga o devolución del operador." /> : <div className="ds-table-wrap"><table className="ds-table"><thead><tr><th>Operador</th><th>Evento</th><th>Turno</th><th className="num">Fondo</th><th className="num">Esperado</th><th className="num">Declarado</th><th className="num">Diferencia</th><th>Estado</th><th>Revisión</th></tr></thead><tbody>
      {rows.map(row => { const expected = row.status === 'OPEN' ? row.live?.expected : row.expected_amount; const difference = Number(row.difference ?? 0); return <tr key={row.id}>
        <td><b>{row.operator?.first_name} {row.operator?.last_name}</b><small>{roleLabel(row.role)}</small></td>
        <td>{row.events?.name}</td>
        <td className="nowrap">{dateTimeShort(row.opened_at)}{row.closed_at && <small>hasta {dateTimeShort(row.closed_at)}</small>}</td>
        <td className="num">{bob(row.opening_float ?? 0)}</td><td className="num">{bob(expected ?? 0)}</td><td className="num">{row.declared_amount ? bob(row.declared_amount) : '—'}</td>
        <td className="num" style={{ color: difference < 0 ? '#ff9eac' : difference > 0 ? '#ffd38a' : undefined }}>{row.difference ? bob(row.difference) : '—'}</td>
        <td><Pill tone={STATUS_TONE[row.status]}>{STATUS_LABEL[row.status]}</Pill>{row.notes && <small>Operador: {row.notes}</small>}{row.review_notes && <small>Admin: {row.review_notes}</small>}</td>
        <td>{['SUBMITTED', 'REVIEWED'].includes(row.status) ? <div className="ds-stack" style={{ minWidth: 190 }}><input className="ds-input" style={{ padding: '8px 10px' }} placeholder="Observación" value={notes[row.id] || ''} onChange={e => setNotes({ ...notes, [row.id]: e.target.value })} aria-label="Observación de revisión" /><div className="s2-row-actions"><Button size="sm" variant="success" onClick={() => void decide(row.id, 'CLOSE')}>Aprobar</Button><Button size="sm" variant="ghost" onClick={() => void decide(row.id, 'OBSERVE')}>Observar</Button></div></div> : row.reviewer ? <small>{row.reviewer.first_name} {row.reviewer.last_name}</small> : null}</td>
      </tr>; })}
    </tbody></table></div>}
  </div></AppShell>;
}

/* ---------- Personal QPass ---------- */
const STAFF_OPTIONS: [string, string][] = [['RECARGADOR', 'Recargador'], ['SUPERVISOR_ACCESOS', 'Supervisor de accesos'], ['SUPERVISOR_MANILLAS', 'Supervisor de manillas'], ['REFUND_OPERATOR', 'Devoluciones']];

export function StaffInviteForm({ fixedEventId, businesses }: { fixedEventId?: string; businesses?: { id: string; name: string }[] }) {
  const invite = useInviteStaff();
  const events = useEventOptions();
  const mail = useMailStatus();
  const [form, setForm] = useState({ firstName: '', lastName: '', email: '', role: 'RECARGADOR', eventId: fixedEventId || '', businessId: '' });
  const [errors, setErrors] = useState<Record<string, string>>({});
  async function submit(event: FormEvent) {
    event.preventDefault();
    const next: Record<string, string> = {};
    if (!form.firstName.trim()) next.firstName = 'Indica el nombre.';
    if (!form.lastName.trim()) next.lastName = 'Indica el apellido.';
    if (!/^\S+@\S+\.\S+$/.test(form.email)) next.email = 'Ingresa un correo válido.';
    if (!form.eventId) next.eventId = 'Elige el evento.';
    if (form.role === 'BUSINESS_USER' && !form.businessId) next.businessId = 'Elige el negocio.';
    setErrors(next);
    if (Object.keys(next).length) return;
    try {
      const result = await invite.mutateAsync({ ...form, businessId: form.role === 'BUSINESS_USER' ? form.businessId : undefined });
      toast.success(result.emailSent ? `Invitación enviada a ${form.email}.` : 'Invitación creada, pero el correo no se pudo enviar. Usa Reenviar.');
      setForm({ ...form, firstName: '', lastName: '', email: '' });
    } catch (error) { toast.error(errorText(error)); }
  }
  const roles: [string, string][] = [...STAFF_OPTIONS, ...(businesses?.length ? [['BUSINESS_USER', 'Representante de negocio'] as [string, string]] : [])];
  return <form className="s2-form-grid" onSubmit={event => void submit(event)} noValidate>
    <Field label="Nombre" value={form.firstName} onChange={e => setForm({ ...form, firstName: e.target.value })} error={errors.firstName} required />
    <Field label="Apellido" value={form.lastName} onChange={e => setForm({ ...form, lastName: e.target.value })} error={errors.lastName} required />
    <Field label="Correo" type="email" value={form.email} onChange={e => setForm({ ...form, email: e.target.value })} error={errors.email} required />
    <SelectField label="Rol" value={form.role} onChange={e => setForm({ ...form, role: e.target.value })} required>{roles.map(([value, label]) => <option key={value} value={value}>{label}</option>)}</SelectField>
    {!fixedEventId && <SelectField label="Evento" value={form.eventId} onChange={e => setForm({ ...form, eventId: e.target.value })} error={errors.eventId} required><option value="">Selecciona</option>{events.data?.filter(ev => ['PROGRAMADO', 'ACTIVO'].includes(ev.status)).map(ev => <option key={ev.id} value={ev.id}>{ev.name}</option>)}</SelectField>}
    {form.role === 'BUSINESS_USER' && <SelectField label="Negocio" value={form.businessId} onChange={e => setForm({ ...form, businessId: e.target.value })} error={errors.businessId} required><option value="">Selecciona</option>{businesses?.map(b => <option key={b.id} value={b.id}>{b.name}</option>)}</SelectField>}
    <div className="s2-wide ds-between"><small className="ds-muted">{mail.data?.provider === 'log' ? 'Modo desarrollo: el correo y su enlace se muestran en la consola de la API (no se envía).' : `Correo vía ${mail.data?.provider ?? '…'}${mail.data && !mail.data.external ? ' (desarrollo: revisa Mailpit en http://localhost:8025)' : ''}.`} La persona define su propia contraseña.</small><Button type="submit" busy={invite.isPending}><Send size={16} aria-hidden />Enviar invitación</Button></div>
  </form>;
}

export function InvitationsTable({ eventId }: { eventId?: string }) {
  const invitations = useStaffInvitations(eventId);
  const resend = useResendInvitation();
  const revoke = useRevokeInvitation();
  const confirm = useConfirm();
  if (invitations.isLoading) return <Skeleton height={120} />;
  if (!invitations.data?.length) return <EmptyState icon={MailPlus} title="Sin invitaciones enviadas" description="Invita a recargadores, supervisores y operadores de devoluciones por correo." />;
  return <div className="ds-table-wrap"><table className="ds-table"><thead><tr><th>Persona</th><th>Rol</th>{!eventId && <th>Evento</th>}<th>Estado</th><th>Enviada</th><th></th></tr></thead><tbody>{invitations.data.map(row => <tr key={row.id}><td><b>{row.first_name} {row.last_name}</b><small>{row.email}</small></td><td>{roleLabel(row.roleKey)}{row.businesses && <small>{row.businesses.name}</small>}</td>{!eventId && <td>{row.events?.name}</td>}<td><Pill tone={STATUS_TONE[row.state]}>{STATUS_LABEL[row.state] || row.state}</Pill></td><td>{shortDate(row.created_at)}<small>vence {shortDate(row.expires_at)}</small></td><td>{row.state !== 'ACEPTADA' && <div className="s2-row-actions"><Button size="sm" variant="ghost" busy={resend.isPending && resend.variables === row.id} onClick={() => resend.mutateAsync(row.id).then(r => toast.success(r.emailSent ? 'Invitación reenviada con un enlace nuevo.' : 'No se pudo enviar el correo.')).catch(e => toast.error(errorText(e)))}>Reenviar</Button>{row.state === 'PENDIENTE' && <Button size="sm" variant="ghost" onClick={async () => { if (await confirm({ title: 'Revocar invitación', description: 'El enlace dejará de funcionar.', confirmLabel: 'Revocar', tone: 'danger' })) revoke.mutateAsync(row.id).then(() => toast.success('Invitación revocada.')).catch(e => toast.error(errorText(e))); }}>Revocar</Button>}</div>}</td></tr>)}</tbody></table></div>;
}

export function AdminStaff() {
  return <AppShell><div className="s2-page ds-stack">
    <PageHeader eyebrow="OPERACIÓN / PERSONAL QPASS" title="Personal QPass" description="Quién trabaja en cada evento, con qué rol, en qué horario y cuánto operó. Invita nuevo personal por correo: nadie recibe contraseñas automáticas, cada persona completa su cuenta. Los ayudantes los gestiona cada negocio." />
    <section className="s2-panel"><div className="ds-card-head"><div className="ds-row"><Users aria-hidden /><h2 style={{ margin: 0 }}>Equipo asignado</h2></div><small className="ds-muted">Para asignar o quitar personal abre el evento → pestaña Personal.</small></div><StaffTeam /></section>
    <section className="s2-panel"><div className="ds-card-head"><div className="ds-row"><Users aria-hidden /><h2 style={{ margin: 0 }}>Invitar trabajador nuevo</h2></div><small className="ds-muted">Para personas que todavía no tienen cuenta en QPass.</small></div><StaffInviteForm /></section>
    <section className="s2-panel"><h2>Invitaciones</h2><InvitationsTable /></section>
  </div></AppShell>;
}

/* ---------- Auditoría global ---------- */
type AuditItem = { id: string; action_type: string; entity_type: string; entity_id: string | null; result: string; reason: string | null; metadata: Record<string, unknown> | null; created_at: string; users: { first_name: string; last_name: string }; event_assignments: { role: string; scope: string | null } | null; events: { id: string; name: string } | null };
export function AdminAudit() {
  const [action, setAction] = useState('');
  const [result, setResult] = useState('');
  const audit = useInfiniteQuery({
    queryKey: ['audit', 'global', action, result], initialPageParam: '',
    queryFn: ({ pageParam }) => { const p = new URLSearchParams({ limit: '50' }); if (action) p.set('action', action); if (result) p.set('result', result); if (pageParam) p.set('before', pageParam); return api<{ items: AuditItem[]; nextCursor: string | null; actions: { action: string; count: number }[] }>(`/management/audit?${p}`); },
    getNextPageParam: page => page.nextCursor ?? undefined,
  });
  const items = audit.data?.pages.flatMap(p => p.items) ?? [];
  const actions = audit.data?.pages[0]?.actions ?? [];
  return <AppShell><div className="s2-page ds-stack">
    <PageHeader eyebrow="CONTROL / AUDITORÍA" title="Auditoría de operaciones críticas" description="Quién hizo qué, cuándo, en qué evento, sobre qué entidad, con qué resultado y por qué motivo." />
    <div className="s2-toolbar"><SelectField label="Acción" value={action} onChange={e => setAction(e.target.value)}><option value="">Todas</option>{actions.map(a => <option key={a.action} value={a.action}>{auditLabel(a.action)} ({a.count})</option>)}</SelectField><SelectField label="Resultado" value={result} onChange={e => setResult(e.target.value)}><option value="">Todos</option><option value="SUCCESS">Correcto</option><option value="DENIED">Rechazado</option></SelectField></div>
    {audit.isLoading ? <Skeleton height={300} /> : !items.length ? <EmptyState icon={ScrollText} title="Sin registros" /> : <div className="ds-table-wrap"><table className="ds-table"><thead><tr><th>Fecha</th><th>Acción</th><th>Actor</th><th>Evento</th><th>Entidad</th><th>Resultado</th><th>Motivo</th></tr></thead><tbody>{items.map(row => <tr key={row.id}><td>{dateTimeShort(row.created_at)}</td><td><b>{auditLabel(row.action_type)}</b></td><td>{row.users.first_name} {row.users.last_name}{row.event_assignments && <small>{roleLabel(row.event_assignments.role, row.event_assignments.scope)}</small>}</td><td>{row.events?.name || '—'}</td><td className="ds-mono">{row.entity_type}{row.entity_id ? ` #${row.entity_id}` : ''}</td><td><Pill tone={row.result === 'SUCCESS' ? 'success' : 'danger'}>{row.result === 'SUCCESS' ? 'Correcto' : 'Rechazado'}</Pill></td><td>{row.reason || '—'}</td></tr>)}</tbody></table></div>}
    {audit.hasNextPage && <Button variant="secondary" busy={audit.isFetchingNextPage} onClick={() => void audit.fetchNextPage()}>Cargar más</Button>}
  </div></AppShell>;
}
