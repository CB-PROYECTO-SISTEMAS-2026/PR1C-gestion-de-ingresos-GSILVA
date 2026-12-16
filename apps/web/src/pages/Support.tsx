import { useState, type FormEvent } from 'react';
import { useSearchParams } from 'react-router-dom';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Camera, Headphones, Send } from 'lucide-react';
import { toast } from 'sonner';
import { api, ApiError } from '../api/client';
import { dateTimeShort, STATUS_LABEL } from '../api/ops';
import AppShell from '../components/AppShell';
import { Button, Callout, EmptyState, Field, PageHeader, Pill, SelectField, Skeleton, State, TextAreaField, type PillTone } from '../components/ui';
import { useConfirm } from '../components/confirm';

type Case = { id: string; code: string; category: string; subject: string; description: string; status: string; admin_note?: string | null; created_at: string; updated_at: string; users?: { first_name: string; last_name: string; email: string; photo_change_allowed_until?: string | null }; events?: { name: string } | null; wallet_transactions?: { id: string; type: string; amount: string }[] };
const CATEGORIES: Record<string, string> = { TICKET: 'Entradas', PAYMENT: 'Pago de entradas', WALLET: 'Billetera y puntos', PURCHASE: 'Compras en tiendas', ACCESS: 'Acceso al evento', PHOTO: 'Fotografía de perfil', SETTLEMENT: 'Liquidación de negocio', OTHER: 'Otro' };
const STATUSES: Record<string, [string, PillTone]> = { OPEN: ['Abierto', 'warning'], IN_REVIEW: ['En revisión', 'info'], RESOLVED: ['Resuelto', 'success'], CLOSED: ['Cerrado', 'neutral'] };
const message = (error: unknown) => error instanceof ApiError ? error.message : 'No se pudo completar la operación.';

export default function SupportPage({ admin = false }: { admin?: boolean }) {
  const queryClient = useQueryClient();
  const confirm = useConfirm();
  const [params] = useSearchParams();
  const [statusFilter, setStatusFilter] = useState('');
  const [categoryFilter, setCategoryFilter] = useState('');
  const [form, setForm] = useState({ category: params.get('category') && CATEGORIES[params.get('category')!] ? params.get('category')! : 'OTHER', subject: '', description: '', eventId: '' });
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [notes, setNotes] = useState<Record<string, string>>({});
  const query = new URLSearchParams();
  if (statusFilter) query.set('status', statusFilter);
  if (categoryFilter) query.set('category', categoryFilter);
  const cases = useQuery({ queryKey: ['support', admin ? 'admin' : 'mine', statusFilter, categoryFilter], queryFn: () => api<Case[]>(admin ? `/support/admin?${query}` : '/support/mine') });
  const myEvents = useQuery({ queryKey: ['support', 'my-events'], queryFn: () => api<{ id: string; name: string }[]>('/support/my-events'), enabled: !admin });
  const create = useMutation({ mutationFn: () => api<Case>('/support', { method: 'POST', body: JSON.stringify({ ...form, eventId: form.eventId || undefined }) }), onSuccess: (result) => { toast.success(`Caso ${result.code} creado. Te avisaremos por correo cuando cambie.`); setForm({ category: 'OTHER', subject: '', description: '', eventId: '' }); queryClient.invalidateQueries({ queryKey: ['support'] }); } });
  const update = useMutation({ mutationFn: ({ id, status }: { id: string; status: string }) => api<Case>(`/support/${id}`, { method: 'PATCH', body: JSON.stringify({ status, adminNote: notes[id] }) }), onSuccess: () => { toast.success('Caso actualizado. El usuario recibe un aviso por correo.'); queryClient.invalidateQueries({ queryKey: ['support'] }); } });
  const authorize = useMutation({ mutationFn: ({ id, reason }: { id: string; reason: string }) => api<{ allowedUntil: string }>(`/support/${id}/authorize-photo-change`, { method: 'POST', body: JSON.stringify({ reason }) }), onSuccess: (r) => { toast.success(`Cambio de foto autorizado hasta ${dateTimeShort(r.allowedUntil)}.`); queryClient.invalidateQueries({ queryKey: ['support'] }); } });

  async function submit(event: FormEvent) {
    event.preventDefault();
    const next: Record<string, string> = {};
    if (form.subject.trim().length < 4) next.subject = 'Escribe un asunto de al menos 4 caracteres.';
    if (form.description.trim().length < 10) next.description = 'Describe el problema con al menos 10 caracteres.';
    setErrors(next);
    if (Object.keys(next).length) return;
    try { await create.mutateAsync(); } catch (error) { toast.error(message(error)); }
  }
  async function save(id: string, status: string) { try { await update.mutateAsync({ id, status }); } catch (error) { toast.error(message(error)); } }
  async function authorizePhoto(item: Case) {
    const reason = notes[item.id]?.trim();
    if (!reason || reason.length < 5) return toast.error('Escribe en la nota el motivo de la autorización (mínimo 5 caracteres).');
    if (!await confirm({ title: 'Autorizar cambio de fotografía', description: `${item.users?.first_name} podrá cambiar su foto una vez durante 24 horas. Quedará registrada la foto anterior, la nueva, el motivo y quién autorizó.`, confirmLabel: 'Autorizar' })) return;
    try { await authorize.mutateAsync({ id: item.id, reason }); } catch (error) { toast.error(message(error)); }
  }

  return <AppShell><div className="s2-page support-page ds-stack"><PageHeader eyebrow={admin ? 'ADMINISTRACIÓN / SOPORTE' : 'TU CUENTA / SOPORTE'} title="Soporte" description={admin ? 'Revisa casos, responde y autoriza excepciones. Los ajustes de saldo pueden citar el código del caso.' : 'Cuéntanos qué ocurrió y consulta el estado de tus casos. Te avisamos por correo cuando haya una respuesta.'} />
    {!admin && <section className="s2-panel"><h2>Nuevo caso</h2>
      {form.category === 'PHOTO' && <Callout tone="info" title="Cambio de fotografía">Tu foto se bloquea 24 h antes de un evento con entrada y durante el evento. Explica por qué necesitas cambiarla; si administración lo autoriza podrás hacerlo una vez desde tu perfil.</Callout>}
      <form className="s2-form-grid" onSubmit={(event) => void submit(event)} noValidate>
        <SelectField label="Categoría" value={form.category} onChange={(event) => setForm({ ...form, category: event.target.value })}>{Object.entries(CATEGORIES).map(([value, label]) => <option key={value} value={value}>{label}</option>)}</SelectField>
        <SelectField label="Evento relacionado (opcional)" value={form.eventId} onChange={(event) => setForm({ ...form, eventId: event.target.value })}><option value="">Ninguno</option>{myEvents.data?.map(event => <option key={event.id} value={event.id}>{event.name}</option>)}</SelectField>
        <div className="s2-wide"><Field label="Asunto" required maxLength={200} value={form.subject} onChange={(event) => setForm({ ...form, subject: event.target.value })} error={errors.subject} /></div>
        <div className="s2-wide"><TextAreaField label="Descripción" required maxLength={5000} value={form.description} onChange={(event) => setForm({ ...form, description: event.target.value })} error={errors.description} hint="Incluye fechas, montos o códigos (por ejemplo de orden o manilla) si los tienes." /></div>
        <div className="s2-wide"><Button type="submit" busy={create.isPending}><Send size={16} aria-hidden />Enviar caso</Button></div>
      </form></section>}
    {admin && <div className="s2-toolbar"><SelectField label="Estado" value={statusFilter} onChange={(event) => setStatusFilter(event.target.value)}><option value="">Todos</option>{Object.entries(STATUSES).map(([value, [label]]) => <option key={value} value={value}>{label}</option>)}</SelectField><SelectField label="Categoría" value={categoryFilter} onChange={(event) => setCategoryFilter(event.target.value)}><option value="">Todas</option>{Object.entries(CATEGORIES).map(([value, label]) => <option key={value} value={value}>{label}</option>)}</SelectField></div>}
    <section className="s2-panel"><h2>{admin ? 'Casos recibidos' : 'Mis casos'}</h2>{cases.isLoading ? <Skeleton height={160} /> : cases.isError ? <State type="error">No se pudieron consultar los casos.</State> : !cases.data?.length ? <EmptyState icon={Headphones} title="No hay casos para mostrar" /> : <div className="support-list">{cases.data.map(item => <article key={item.id}>
      <div className="support-meta"><b className="ds-mono">{item.code}</b><Pill tone={STATUSES[item.status]?.[1] ?? 'neutral'}>{STATUSES[item.status]?.[0] ?? STATUS_LABEL[item.status] ?? item.status}</Pill><Pill tone="violet">{CATEGORIES[item.category] ?? item.category}</Pill><small>{dateTimeShort(item.created_at)}</small></div>
      <h3>{item.subject}</h3><p>{item.description}</p>
      <small>{item.events ? `${item.events.name}` : 'Sin evento'}{item.users ? ` · ${item.users.first_name} ${item.users.last_name} · ${item.users.email}` : ''}</small>
      {!!item.wallet_transactions?.length && <small>Ajustes vinculados: {item.wallet_transactions.map(t => `#${t.id} (${t.amount} pts)`).join(', ')}</small>}
      {item.admin_note && !admin && <p className="support-note"><strong>Respuesta de administración:</strong> {item.admin_note}</p>}
      {admin && <div className="support-actions"><TextAreaField label="Nota para el usuario" value={notes[item.id] ?? item.admin_note ?? ''} onChange={(event) => setNotes({ ...notes, [item.id]: event.target.value })} /><div className="s2-row-actions"><select aria-label={`Estado de ${item.code}`} className="ds-input" style={{ padding: '10px 12px' }} defaultValue={item.status} onChange={(event) => void save(item.id, event.target.value)}>{Object.entries(STATUSES).map(([value, [label]]) => <option key={value} value={value}>{label}</option>)}</select><Button size="sm" variant="secondary" busy={update.isPending && update.variables?.id === item.id} onClick={() => void save(item.id, item.status)}>Guardar nota</Button>{item.category === 'PHOTO' && item.status !== 'CLOSED' && <Button size="sm" variant="ghost" busy={authorize.isPending} onClick={() => void authorizePhoto(item)}><Camera size={14} aria-hidden />Autorizar cambio de foto</Button>}</div>{item.users?.photo_change_allowed_until && new Date(item.users.photo_change_allowed_until) > new Date() && <small className="ds-muted">Cambio de foto habilitado hasta {dateTimeShort(item.users.photo_change_allowed_until)}.</small>}</div>}
    </article>)}</div>}</section>
  </div></AppShell>;
}
