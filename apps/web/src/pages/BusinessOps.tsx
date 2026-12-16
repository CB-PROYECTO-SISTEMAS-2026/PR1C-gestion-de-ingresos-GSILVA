import { useState, type FormEvent } from 'react';
import { Boxes, ClipboardCheck, History, Landmark, MailPlus, PackagePlus, PauseCircle, PlayCircle, Plus, Send, X } from 'lucide-react';
import { toast } from 'sonner';
import type { Business } from '../api/sprint3';
import { bob, dateTimeShort, downloadFile, errorText, pts, shortDate, STATUS_LABEL, STATUS_TONE, useHelperInvitations, useInventory, useInventorySettings, useInviteHelper, useMoveStock, useRequestSettlement, useResendInvitation, useRevokeInvitation, useSettlementView, useStockMovements, type InventoryItem } from '../api/ops';
import { Button, Callout, EmptyState, Field, Pill, SelectField, Skeleton, State, Stat, TextAreaField } from '../components/ui';
import { useConfirm } from '../components/confirm';

const MOVE_LABEL: Record<string, string> = { INITIAL: 'Stock inicial', RESTOCK: 'Reposición', ADJUSTMENT: 'Ajuste', CORRECTION: 'Corrección de conteo', SALE: 'Venta' };
/** Qué hace cada pestaña del formulario de stock, en palabras del negocio. */
const MODE_HELP: Record<string, string> = {
  RESTOCK: 'Llegó mercadería: suma unidades al stock de esta tienda.',
  ADJUSTMENT: 'Mermas, roturas o regalos: resta (o suma) unidades con un motivo. Ej.: −2 por botellas rotas.',
  CORRECTION: 'Contaste físicamente: reemplaza el stock por la cantidad real contada.',
  HISTORY: 'Todos los movimientos de este producto en esta tienda: stock inicial, reposiciones, ajustes, correcciones y cada venta.',
};

/* ---------- Inventario por tienda ---------- */
export function InventoryPanel({ eventId, business }: { eventId: string; business: Business }) {
  const businessId = business.business_id;
  const inventory = useInventory(eventId, businessId);
  const move = useMoveStock(eventId, businessId);
  const settings = useInventorySettings(eventId, businessId);
  const [storeFilter, setStoreFilter] = useState('');
  const [selected, setSelected] = useState<InventoryItem>();
  const [mode, setMode] = useState<'RESTOCK' | 'ADJUSTMENT' | 'CORRECTION' | 'HISTORY'>('RESTOCK');
  const [quantity, setQuantity] = useState('');
  const [reason, setReason] = useState('');
  const [threshold, setThreshold] = useState('');
  const history = useStockMovements(eventId, businessId, mode === 'HISTORY' ? selected?.inventoryId : undefined);
  const rows = (inventory.data?.items ?? []).filter(item => !storeFilter || item.storeId === storeFilter);
  const open = (item: InventoryItem, next: typeof mode) => { setSelected(item); setMode(next); setQuantity(''); setReason(''); setThreshold(String(item.threshold)); };

  async function submit(event: FormEvent) {
    event.preventDefault();
    if (!selected || mode === 'HISTORY') return;
    const value = Number(quantity);
    if (!Number.isInteger(value) || (mode === 'RESTOCK' && value <= 0) || (mode === 'CORRECTION' && value < 0) || (mode === 'ADJUSTMENT' && value === 0)) return toast.error(mode === 'ADJUSTMENT' ? 'Indica un número entero distinto de 0 (negativo para mermas).' : 'Indica una cantidad entera válida.');
    if (mode !== 'RESTOCK' && reason.trim().length < 4) return toast.error('Indica el motivo del ajuste.');
    try {
      await move.mutateAsync({ storeId: selected.storeId, productId: selected.productId, type: mode, quantity: value, reason: reason.trim() || undefined, lowStockThreshold: threshold !== '' && Number(threshold) !== selected.threshold ? Number(threshold) : undefined });
      toast.success(mode === 'RESTOCK' ? `Reposición de ${value} unidades registrada.` : 'Stock actualizado con historial.');
      setSelected(undefined);
    } catch (error) { toast.error(errorText(error)); }
  }
  const confirm = useConfirm();
  async function toggleTracking(item: InventoryItem) {
    if (item.tracked && !await confirm({ title: `Dejar de controlar ${item.productName}`, description: `En ${item.storeName} se podrá vender sin límite de unidades y ya no habrá alertas de stock. El historial se conserva y puedes volver a activarlo.`, confirmLabel: 'Dejar de controlar', tone: 'danger' })) return;
    try { await settings.mutateAsync({ storeId: item.storeId, productId: item.productId, isActive: !item.tracked }); toast.success(item.tracked ? 'Control de stock desactivado en esta tienda.' : 'Control de stock activado.'); }
    catch (error) { toast.error(errorText(error)); }
  }

  if (inventory.isLoading) return <Skeleton height={280} />;
  if (inventory.isError) return <State type="error">No se pudo cargar el inventario.</State>;
  return <div className="ds-stack">
    <div className="ds-grid ds-grid-3">
      <Stat icon={Boxes} label="Productos por tienda" value={inventory.data!.items.length} foot={`${inventory.data!.items.filter(i => i.tracked).length} con control de stock`} />
      <Stat icon={Boxes} label="Stock bajo" value={inventory.data!.alerts.low} tone="warning" />
      <Stat icon={Boxes} label="Agotados" value={inventory.data!.alerts.out} tone="danger" foot="No se pueden vender" />
    </div>
    <section className="s2-panel">
      <div className="ds-card-head"><h2 style={{ margin: 0 }}>Inventario por tienda</h2><SelectField label="Tienda" value={storeFilter} onChange={e => setStoreFilter(e.target.value)}><option value="">Todas las tiendas</option>{business.businesses.stores.map(store => <option key={store.id} value={store.id}>{store.name}</option>)}</SelectField></div>
      <div className="stock-legend" aria-label="Qué hace cada botón">
        <span><Plus size={14} aria-hidden /><b>Reponer</b> suma lo que llegó.</span>
        <span><ClipboardCheck size={14} aria-hidden /><b>Ajustar o contar</b> registra mermas o el conteo físico, con motivo.</span>
        <span><History size={14} aria-hidden /><b>Historial</b> muestra cada movimiento y venta.</span>
        <span><PauseCircle size={14} aria-hidden /><b>Pausar control</b> permite vender sin límite (sin alertas).</span>
        <small>Cada venta descuenta stock automáticamente; con stock 0 el producto aparece agotado y no se puede cobrar.</small>
      </div>
      {!rows.length ? <EmptyState icon={PackagePlus} title="Sin productos en este evento" description="Crea productos y asígnales stock por tienda." /> : <div className="ds-table-wrap"><table className="ds-table"><thead><tr><th>Producto</th><th>Tienda</th><th className="num">Precio</th><th className="num">Stock</th><th>Estado</th><th>Acciones</th></tr></thead><tbody>
        {rows.map(item => <tr key={`${item.storeId}:${item.productId}`}>
          <td><b>{item.productName}</b>{!item.productActive && <small>Producto inactivo</small>}{!item.available && <small>No disponible en esta tienda</small>}</td>
          <td>{item.storeName}</td>
          <td className="num">{pts(item.price)}</td>
          <td className="num">{item.tracked ? <b>{item.stock}</b> : '—'}{item.tracked && <small>Alerta en {item.threshold}</small>}</td>
          <td><Pill tone={STATUS_TONE[item.status]}>{STATUS_LABEL[item.status]}</Pill></td>
          <td><div className="s2-row-actions stock-actions">
            <Button size="sm" variant="secondary" onClick={() => open(item, 'RESTOCK')} title="Suma unidades que llegaron"><Plus size={14} aria-hidden />{item.tracked ? 'Reponer' : 'Cargar stock'}</Button>
            {item.tracked && <Button size="sm" variant="ghost" onClick={() => open(item, 'ADJUSTMENT')} title="Mermas, roturas o conteo físico"><ClipboardCheck size={14} aria-hidden />Ajustar o contar</Button>}
            {item.inventoryId && <Button size="sm" variant="ghost" onClick={() => open(item, 'HISTORY')} title="Ver movimientos y ventas" aria-label={`Historial de ${item.productName} en ${item.storeName}`}><History size={14} aria-hidden />Historial</Button>}
            {item.inventoryId && <Button size="sm" variant="ghost" onClick={() => void toggleTracking(item)} title={item.tracked ? 'Vender sin límite de stock' : 'Volver a controlar el stock'}>{item.tracked ? <><PauseCircle size={14} aria-hidden />Pausar control</> : <><PlayCircle size={14} aria-hidden />Reactivar control</>}</Button>}
          </div></td>
        </tr>)}
      </tbody></table></div>}
    </section>
    {selected && <section className="s2-panel" aria-live="polite">
      <div className="ds-card-head"><div><h2 style={{ margin: 0 }}>{selected.productName} · {selected.storeName}</h2><small className="ds-muted">Stock actual: {selected.tracked ? selected.stock : 'sin control'}</small></div><Button variant="ghost" size="sm" onClick={() => setSelected(undefined)} aria-label="Cerrar"><X size={16} aria-hidden /></Button></div>
      <div className="ds-tabs" role="tablist">{(['RESTOCK', 'ADJUSTMENT', 'CORRECTION', 'HISTORY'] as const).map(item => <button key={item} type="button" role="tab" aria-selected={mode === item} className={mode === item ? 'active' : ''} onClick={() => setMode(item)}>{item === 'HISTORY' ? 'Historial' : item === 'CORRECTION' ? 'Conteo físico' : MOVE_LABEL[item]}</button>)}</div>
      <p className="ds-muted" style={{ margin: '4px 0 0' }}>{MODE_HELP[mode]}</p>
      {mode === 'HISTORY' ? (history.isLoading ? <Skeleton height={120} /> : !history.data?.length ? <EmptyState icon={History} title="Sin movimientos todavía" /> : <div className="ds-table-wrap"><table className="ds-table"><thead><tr><th>Fecha</th><th>Movimiento</th><th className="num">Cambio</th><th className="num">Queda</th><th>Responsable</th></tr></thead><tbody>{history.data.map(row => <tr key={row.id}><td>{dateTimeShort(row.created_at)}</td><td>{MOVE_LABEL[row.type] || row.type}{row.reason && <small>{row.reason}</small>}{row.sale_id && <small>Venta #{row.sale_id}</small>}</td><td className="num" style={{ color: row.quantity_delta < 0 ? '#ff9eac' : '#8ff0c4' }}>{row.quantity_delta > 0 ? '+' : ''}{row.quantity_delta}</td><td className="num">{row.quantity_after}</td><td>{row.users.first_name} {row.users.last_name}</td></tr>)}</tbody></table></div>)
        : <form className="s2-form-grid" onSubmit={event => void submit(event)} noValidate>
          <Field label={mode === 'RESTOCK' ? 'Unidades a sumar' : mode === 'ADJUSTMENT' ? 'Cambio (negativo para mermas)' : 'Conteo físico actual'} inputMode="numeric" value={quantity} onChange={e => setQuantity(e.target.value)} required hint={mode === 'CORRECTION' ? 'Reemplaza el stock por lo contado.' : undefined} />
          <Field label="Alerta de stock bajo en" type="number" min={0} value={threshold} onChange={e => setThreshold(e.target.value)} hint="Se marca STOCK BAJO cuando quede esta cantidad o menos." />
          {mode !== 'RESTOCK' && <TextAreaField label="Motivo" value={reason} onChange={e => setReason(e.target.value)} required maxLength={255} />}
          <div className="s2-wide"><Button type="submit" busy={move.isPending}>{mode === 'RESTOCK' ? 'Registrar reposición' : 'Guardar ajuste'}</Button></div>
        </form>}
    </section>}
  </div>;
}

/* ---------- Invitaciones de ayudantes ---------- */
export function HelperInvitations({ eventId, business }: { eventId: string; business: Business }) {
  const businessId = business.business_id;
  const stores = business.businesses.stores.filter(store => store.event_stores[0]?.is_active);
  const invitations = useHelperInvitations(eventId, businessId);
  const invite = useInviteHelper(eventId, businessId);
  const resend = useResendInvitation();
  const revoke = useRevokeInvitation();
  const confirm = useConfirm();
  const [form, setForm] = useState({ firstName: '', lastName: '', email: '', storeId: '' });
  const [errors, setErrors] = useState<Record<string, string>>({});
  async function submit(event: FormEvent) {
    event.preventDefault();
    const next: Record<string, string> = {};
    if (!form.firstName.trim()) next.firstName = 'Indica el nombre.';
    if (!form.lastName.trim()) next.lastName = 'Indica el apellido.';
    if (!/^\S+@\S+\.\S+$/.test(form.email)) next.email = 'Ingresa un correo válido.';
    if (!form.storeId) next.storeId = 'Elige la tienda.';
    setErrors(next);
    if (Object.keys(next).length) return;
    try {
      const result = await invite.mutateAsync(form);
      toast.success(result.emailSent ? `Invitación enviada a ${form.email}.` : 'Invitación creada, pero el correo no se pudo enviar. Usa Reenviar.');
      setForm({ firstName: '', lastName: '', email: '', storeId: '' });
    } catch (error) { toast.error(errorText(error)); }
  }
  return <section className="s2-panel">
    <div className="ds-card-head"><div className="ds-row"><MailPlus aria-hidden /><h2 style={{ margin: 0 }}>Invitar ayudante</h2></div></div>
    <p>La persona recibe un correo, completa su cuenta (CI, teléfono, contraseña propia y foto) y queda vinculada solo a tu negocio y a la tienda elegida.</p>
    {!stores.length ? <Callout tone="warning">Crea una tienda activa antes de invitar ayudantes.</Callout> : <form className="s2-form-grid" onSubmit={event => void submit(event)} noValidate>
      <Field label="Nombre" value={form.firstName} onChange={e => setForm({ ...form, firstName: e.target.value })} error={errors.firstName} required />
      <Field label="Apellido" value={form.lastName} onChange={e => setForm({ ...form, lastName: e.target.value })} error={errors.lastName} required />
      <Field label="Correo" type="email" value={form.email} onChange={e => setForm({ ...form, email: e.target.value })} error={errors.email} required />
      <SelectField label="Tienda" value={form.storeId} onChange={e => setForm({ ...form, storeId: e.target.value })} error={errors.storeId} required><option value="">Selecciona</option>{stores.map(store => <option key={store.id} value={store.id}>{store.name}</option>)}</SelectField>
      <div className="s2-wide"><Button type="submit" busy={invite.isPending}><Send size={16} aria-hidden />Enviar invitación</Button></div>
    </form>}
    {!!invitations.data?.length && <><hr className="ds-divider" /><div className="ds-table-wrap"><table className="ds-table"><thead><tr><th>Persona</th><th>Tienda</th><th>Estado</th><th>Vence</th><th></th></tr></thead><tbody>{invitations.data.map(row => <tr key={row.id}><td><b>{row.first_name} {row.last_name}</b><small>{row.email}</small></td><td>{row.stores?.name}</td><td><Pill tone={STATUS_TONE[row.state]}>{STATUS_LABEL[row.state] || row.state}</Pill></td><td>{shortDate(row.expires_at)}</td><td>{row.state !== 'ACEPTADA' && <div className="s2-row-actions"><Button size="sm" variant="ghost" busy={resend.isPending && resend.variables === row.id} onClick={() => resend.mutateAsync(row.id).then(r => toast.success(r.emailSent ? 'Invitación reenviada con un enlace nuevo.' : 'No se pudo enviar el correo.')).catch(e => toast.error(errorText(e)))}>Reenviar</Button>{row.state === 'PENDIENTE' && <Button size="sm" variant="ghost" onClick={async () => { if (await confirm({ title: 'Revocar invitación', description: 'El enlace dejará de funcionar.', confirmLabel: 'Revocar', tone: 'danger' })) revoke.mutateAsync(row.id).then(() => toast.success('Invitación revocada.')).catch(e => toast.error(errorText(e))); }}>Revocar</Button>}</div>}</td></tr>)}</tbody></table></div></>}
  </section>;
}

/* ---------- Liquidaciones del negocio ---------- */
export function SettlementsPanel({ eventId, business }: { eventId: string; business: Business }) {
  const businessId = business.business_id;
  const view = useSettlementView(eventId, businessId);
  const request = useRequestSettlement(eventId, businessId);
  const confirm = useConfirm();
  const [notes, setNotes] = useState('');
  if (view.isLoading) return <Skeleton height={260} />;
  if (view.isError || !view.data) return <State type="error">No se pudo cargar la liquidación.</State>;
  const { preview, open, history, eventFinished, allTime, eventEndsAt } = view.data;
  async function submit() {
    const ok = await confirm({ title: 'Solicitar liquidación', description: `Se liquidarán ${preview.salesCount} ventas (${pts(preview.grossPoints)}) por ${bob(preview.netPayable)}. Las ventas posteriores irán a una liquidación nueva.`, confirmLabel: 'Solicitar' });
    if (!ok) return;
    try { const row = await request.mutateAsync(notes.trim() || undefined); toast.success(`Liquidación ${row.code} enviada a administración.`); setNotes(''); }
    catch (error) { toast.error(errorText(error)); }
  }
  return <div className="ds-stack">
    <div className="ds-grid ds-grid-4">
      <Stat icon={Landmark} label="Ventas del evento" value={pts(allTime.points)} foot={`${allTime.count} ventas`} />
      <Stat icon={Landmark} label="Por liquidar" value={pts(preview.grossPoints)} foot={`${preview.salesCount} ventas nuevas`} tone="accent" />
      <Stat icon={Landmark} label="Monto equivalente" value={bob(preview.grossAmount)} foot={`1 punto = Bs ${1 / preview.pointsPerBob}`} />
      <Stat icon={Landmark} label="Neto a cobrar" value={bob(preview.netPayable)} foot={`Comisión QPass ${(Number(preview.commissionRate) * 100).toFixed(0)} %`} tone="success" />
    </div>
    <section className="s2-panel">
      <h2>Solicitar liquidación</h2>
      {!eventFinished ? <Callout tone="info" title="Disponible cuando termine el evento">La liquidación se solicita con el evento finalizado{eventEndsAt ? ` (${dateTimeShort(eventEndsAt)})` : ''}, para incluir todas las ventas. Mientras tanto, arriba ves el resumen en tiempo real.</Callout>
        : open ? <Callout tone="warning" title={`${open.code} · ${STATUS_LABEL[open.status]}`}>{open.status === 'PENDING' ? 'Administración está revisando la solicitud.' : 'Aprobada: coordina la entrega del dinero. Presenta tu CI; el personal verificará tu identidad con tu foto.'}</Callout>
        : preview.salesCount === 0 ? <EmptyState icon={Landmark} title="No hay ventas nuevas para liquidar" /> : <div className="ds-stack"><TextAreaField label="Notas para administración (opcional)" value={notes} onChange={e => setNotes(e.target.value)} maxLength={1000} /><Button busy={request.isPending} onClick={() => void submit()}>Solicitar liquidación de {bob(preview.netPayable)}</Button></div>}
    </section>
    <section className="s2-panel"><h2>Historial</h2>{!history.length ? <EmptyState icon={Landmark} title="Sin liquidaciones todavía" /> : <div className="ds-table-wrap"><table className="ds-table"><thead><tr><th>Código</th><th>Periodo</th><th className="num">Ventas</th><th className="num">Neto</th><th>Estado</th><th></th></tr></thead><tbody>{history.map(row => <tr key={row.id}><td className="ds-mono">{row.code}</td><td>{row.period_start ? shortDate(row.period_start) : 'Inicio del evento'} – {shortDate(row.period_end)}</td><td className="num">{row.sales_count}</td><td className="num">{bob(row.net_payable)}{Number(row.adjustments_amount) ? <small>Ajuste {bob(row.adjustments_amount)}{row.adjustments_reason ? `: ${row.adjustments_reason}` : ''}</small> : null}</td><td><Pill tone={STATUS_TONE[row.status]}>{STATUS_LABEL[row.status]}</Pill>{row.review_reason && <small>{row.review_reason}</small>}{row.paid_at && <small>Pagada {dateTimeShort(row.paid_at)} a {row.recipient_name_snapshot}</small>}</td><td>{row.status === 'PAID' && <Button size="sm" variant="secondary" onClick={() => downloadFile(`/settlements/${row.id}/receipt`, `${row.code}.pdf`).catch(e => toast.error(errorText(e)))}>Comprobante</Button>}</td></tr>)}</tbody></table></div>}</section>
  </div>;
}
