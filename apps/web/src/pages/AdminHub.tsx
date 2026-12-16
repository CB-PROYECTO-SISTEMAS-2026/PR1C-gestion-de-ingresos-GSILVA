import { useMemo, useState, type FormEvent } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { toast } from 'sonner';
import { AlertTriangle, ArrowRight, BarChart3, Boxes, CheckCircle2, Download, ExternalLink, Landmark, Plus, ReceiptText, Store, Ticket, UserRound, Users, WalletCards, XCircle } from 'lucide-react';
import AppShell from '../components/AppShell';
import { api } from '../api/client';
import { bob, dateTimeShort, errorText, roleLabel, shortDate, STATUS_LABEL, STATUS_TONE } from '../api/ops';
import { publicImageUrl } from '../api/media-url';
import { eventTheme } from '../api/event-theme';
import { Button, Callout, EmptyState, Field, PageHeader, Pill, SelectField, Skeleton, Stat, State } from '../components/ui';
import { useConfirm } from '../components/confirm';

type EventOption = { id: string; name: string; status: string };
const useEventOptions = () => useQuery({ queryKey: ['management', 'events', 'options'], queryFn: () => api<EventOption[]>('/management/events') });

/* ======================================================================
   Pagos de entradas · todos los eventos
   ====================================================================== */
type PaymentOrder = {
  id: string; status: string; total_amount: string; created_at: string; updated_at?: string; reservation_expires_at?: string;
  users: { first_name: string; last_name: string; email: string };
  events: { id: string; name: string; start_at: string; primary_color?: string | null; accent_color?: string | null; media_assets_events_logo_asset_idTomedia_assets?: { url: string } };
  tickets: { id: string; beneficiary_name: string; beneficiary_email: string; status: string; unit_price_snapshot: string; ticket_types: { name: string } }[];
  payment_receipts: { id: string; url: string; original_filename: string; created_at?: string; reviewed_at?: string; approved?: boolean | null; rejection_reason?: string | null }[];
};
const PAYMENT_TABS: [string, string][] = [['PENDIENTE_APROBACION', 'Por revisar'], ['APROBADA', 'Aprobadas'], ['RECHAZADA', 'Rechazadas'], ['ESPERANDO_PAGO', 'Esperando pago'], ['EXPIRADA', 'Vencidas']];
const REJECT_REASONS = ['El monto del comprobante no coincide con el total de la orden.', 'El comprobante no es legible o está incompleto.', 'El pago no figura en el extracto bancario de QPass.', 'El comprobante corresponde a otra orden.'];

function ReceiptReview({ order, onDone }: { order: PaymentOrder; onDone: () => void }) {
  const confirm = useConfirm();
  const [reason, setReason] = useState('');
  const [zoom, setZoom] = useState(false);
  const receipt = order.payment_receipts[0];
  const review = useMutation({
    mutationFn: (decision: 'approve' | 'reject') => api(`/management/events/${order.events.id}/orders/${order.id}/${decision}`, { method: 'POST', body: decision === 'reject' ? JSON.stringify({ reason }) : undefined }),
    onSuccess: (_, decision) => { toast.success(decision === 'approve' ? `Orden #${order.id} aprobada: las entradas ya son válidas.` : `Orden #${order.id} rechazada y cupos liberados.`); onDone(); },
    onError: error => toast.error(errorText(error)),
  });
  async function decide(decision: 'approve' | 'reject') {
    if (decision === 'reject' && reason.trim().length < 10) return toast.error('Explica el motivo del rechazo (mínimo 10 caracteres): el comprador lo verá.');
    const ok = await confirm(decision === 'approve'
      ? { title: `Aprobar la orden #${order.id}`, description: `Confirmas que recibiste ${bob(order.total_amount)} en la cuenta de QPass. Las ${order.tickets.length} entradas pasan a válidas y cada titular recibe su acceso.`, confirmLabel: 'Aprobar pago' }
      : { title: `Rechazar la orden #${order.id}`, description: 'Se liberan los cupos y el comprador verá el motivo. Esta acción no se puede deshacer.', confirmLabel: 'Rechazar', tone: 'danger' });
    if (ok) review.mutate(decision);
  }
  const waiting = Math.max(0, Math.round((Date.now() - new Date(receipt?.created_at ?? order.created_at).getTime()) / 3_600_000));
  return <article className="pay-review event-workspace" style={eventTheme(order.events)}>
    <button type="button" className={`pay-receipt${zoom ? ' is-zoom' : ''}`} onClick={() => setZoom(!zoom)} aria-label={zoom ? 'Reducir comprobante' : 'Ampliar comprobante'}>
      {receipt?.url ? <img src={receipt.url} alt={`Comprobante de la orden ${order.id}`} loading="lazy" /> : <span>Sin comprobante</span>}
    </button>
    <div className="pay-body">
      <div className="ds-between"><span className="pay-event">{order.events.media_assets_events_logo_asset_idTomedia_assets?.url && <img src={publicImageUrl(order.events.media_assets_events_logo_asset_idTomedia_assets.url, 120)} alt="" />}{order.events.name}</span><Pill tone={waiting >= 24 ? 'danger' : waiting >= 6 ? 'warning' : 'info'}>{waiting < 1 ? 'Recibido hace minutos' : `Esperando ${waiting} h`}</Pill></div>
      <h3>Orden #{order.id} · <span className="pay-amount">{bob(order.total_amount)}</span></h3>
      <p className="ds-muted">Compró <b>{order.users.first_name} {order.users.last_name}</b> · {order.users.email} · {dateTimeShort(order.created_at)}</p>
      <ul className="pay-tickets">{order.tickets.map(t => <li key={t.id}><Ticket size={15} aria-hidden /><span><b>{t.beneficiary_name}</b><small>{t.ticket_types.name} · {t.beneficiary_email}</small></span><strong>{bob(t.unit_price_snapshot)}</strong></li>)}</ul>
      <Callout tone="info" title="Qué verificar">Que el monto del comprobante sea exactamente <b>{bob(order.total_amount)}</b>, que el destinatario sea QPass y que el pago figure en el extracto. La glosa debería decir <b>QPass-{order.id}</b>.</Callout>
      <div className="pay-actions">
        <Button variant="success" busy={review.isPending && review.variables === 'approve'} onClick={() => void decide('approve')}><CheckCircle2 size={17} aria-hidden />Aprobar pago</Button>
        <div className="pay-reject">
          <select className="ds-input" value={REJECT_REASONS.includes(reason) ? reason : ''} onChange={e => setReason(e.target.value)} aria-label="Motivo frecuente de rechazo"><option value="">Motivo del rechazo…</option>{REJECT_REASONS.map(r => <option key={r} value={r}>{r}</option>)}</select>
          <input className="ds-input" placeholder="O escribe el motivo" value={reason} onChange={e => setReason(e.target.value)} maxLength={300} />
          <Button variant="ghost" busy={review.isPending && review.variables === 'reject'} onClick={() => void decide('reject')}><XCircle size={17} aria-hidden />Rechazar</Button>
        </div>
      </div>
    </div>
  </article>;
}

export function AdminPayments() {
  const [params, setParams] = useSearchParams();
  const status = params.get('status') || 'PENDIENTE_APROBACION';
  const eventId = params.get('eventId') || '';
  const events = useEventOptions();
  const q = useQueryClient();
  const set = (key: string, value: string) => { const next = new URLSearchParams(params); if (value) next.set(key, value); else next.delete(key); setParams(next); };
  const payments = useQuery({ queryKey: ['management', 'payments', status, eventId], queryFn: () => api<{ orders: PaymentOrder[]; counts: { status: string; count: number; amount: string }[] }>(`/management/payments?status=${status}${eventId ? `&eventId=${eventId}` : ''}`) });
  const count = (s: string) => payments.data?.counts.find(c => c.status === s);
  const refresh = () => { void q.invalidateQueries({ queryKey: ['management', 'payments'] }); void q.invalidateQueries({ queryKey: ['management', 'overview'] }); };
  return <AppShell><div className="s2-page ds-stack">
    <PageHeader eyebrow="OPERACIÓN / PAGOS DE ENTRADAS" title="Pagos de entradas" description="Los asistentes pagan con el QR bancario de QPass y suben su comprobante. Revisa cada comprobante: al aprobarlo las entradas se vuelven válidas; al rechazarlo se liberan los cupos y el comprador ve el motivo." />
    <div className="ds-grid ds-grid-4">
      <Stat icon={ReceiptText} label="Por revisar" value={count('PENDIENTE_APROBACION')?.count ?? 0} foot={bob(count('PENDIENTE_APROBACION')?.amount ?? 0)} tone="warning" />
      <Stat icon={CheckCircle2} label="Aprobadas" value={count('APROBADA')?.count ?? 0} foot={`Ingresos ${bob(count('APROBADA')?.amount ?? 0)}`} tone="success" />
      <Stat icon={XCircle} label="Rechazadas" value={count('RECHAZADA')?.count ?? 0} foot="Cupos liberados" tone="danger" />
      <Stat icon={WalletCards} label="Esperando pago" value={count('ESPERANDO_PAGO')?.count ?? 0} foot="Reservas sin comprobante" tone="info" />
    </div>
    <div className="ds-tabs" role="tablist">{PAYMENT_TABS.map(([value, label]) => <button key={value} type="button" role="tab" aria-selected={status === value} className={status === value ? 'active' : ''} onClick={() => set('status', value === 'PENDIENTE_APROBACION' ? '' : value)}>{label}<b>{count(value)?.count ?? 0}</b></button>)}</div>
    <div className="s2-toolbar"><SelectField label="Evento" value={eventId} onChange={e => set('eventId', e.target.value)}><option value="">Todos los eventos</option>{events.data?.map(ev => <option key={ev.id} value={ev.id}>{ev.name}</option>)}</SelectField></div>
    {payments.isLoading ? <Skeleton height={320} /> : payments.isError ? <State type="error">{errorText(payments.error, 'No se pudieron cargar los pagos.')}</State> : !payments.data?.orders.length
      ? <EmptyState icon={ReceiptText} title={status === 'PENDIENTE_APROBACION' ? '¡Todo al día! No hay comprobantes por revisar' : 'Sin órdenes en este estado'} description={status === 'PENDIENTE_APROBACION' ? 'Cuando un comprador suba su comprobante aparecerá aquí, el más antiguo primero.' : 'Prueba con otro estado o evento.'} />
      : status === 'PENDIENTE_APROBACION'
        ? <div className="ds-stack">{payments.data.orders.map(order => <ReceiptReview key={order.id} order={order} onDone={refresh} />)}</div>
        : <div className="ds-table-wrap"><table className="ds-table"><thead><tr><th>Orden</th><th>Evento</th><th>Comprador</th><th>Entradas</th><th className="num">Total</th><th>Estado</th><th>Detalle</th></tr></thead><tbody>{payments.data.orders.map(o => <tr key={o.id}>
          <td className="ds-mono">#{o.id}<small>{dateTimeShort(o.created_at)}</small></td>
          <td>{o.events.name}</td>
          <td><b>{o.users.first_name} {o.users.last_name}</b><small>{o.users.email}</small></td>
          <td>{o.tickets.length}<small>{[...new Set(o.tickets.map(t => t.ticket_types.name))].join(', ')}</small></td>
          <td className="num"><b>{bob(o.total_amount)}</b></td>
          <td><Pill tone={STATUS_TONE[o.status]}>{STATUS_LABEL[o.status] ?? o.status}</Pill></td>
          <td>{o.status === 'RECHAZADA' ? <small>{o.payment_receipts[0]?.rejection_reason}</small> : o.status === 'APROBADA' ? <small>Aprobada {o.payment_receipts[0]?.reviewed_at ? dateTimeShort(o.payment_receipts[0].reviewed_at) : ''}</small> : o.status === 'ESPERANDO_PAGO' ? <small>Reserva hasta {o.reservation_expires_at ? dateTimeShort(o.reservation_expires_at) : '—'}</small> : <small>Venció sin comprobante; cupos liberados</small>}{o.payment_receipts[0]?.url && <a className="s2-text" href={o.payment_receipts[0].url} target="_blank" rel="noreferrer">Ver comprobante <ExternalLink size={12} aria-hidden /></a>}</td>
        </tr>)}</tbody></table></div>}
  </div></AppShell>;
}

/* ======================================================================
   Negocios asociados
   ====================================================================== */
type BusinessRow = { id: string; name: string; created_at: string; stores: { id: string; name: string }[]; products: { id: string; name: string; base_price: string }[]; representatives: { id: string; first_name: string; last_name: string; email: string; photo: string | null }[]; helpers: number; events: { id: string; name: string; status: string; start_at: string }[]; sales: string; salesCount: number; paid: string; pending: string };

export function AdminBusinesses() {
  const q = useQueryClient();
  const businesses = useQuery({ queryKey: ['management', 'businesses'], queryFn: () => api<BusinessRow[]>('/management/businesses') });
  const [name, setName] = useState('');
  const create = useMutation({ mutationFn: () => api('/management/businesses', { method: 'POST', body: JSON.stringify({ name: name.trim() }) }), onSuccess: () => { toast.success(`Negocio «${name.trim()}» registrado. Asócialo a un evento desde el evento → Negocios.`); setName(''); void q.invalidateQueries({ queryKey: ['management', 'businesses'] }); void q.invalidateQueries({ queryKey: ['management', 'catalogs'] }); }, onError: e => toast.error(errorText(e)) });
  const rows = useMemo(() => businesses.data ?? [], [businesses.data]);
  const totals = useMemo(() => rows.reduce((t, b) => ({ stores: t.stores + b.stores.length, sales: t.sales + Number(b.sales), pending: t.pending + Number(b.pending), paid: t.paid + Number(b.paid) }), { stores: 0, sales: 0, pending: 0, paid: 0 }), [rows]);
  function submit(e: FormEvent) { e.preventDefault(); if (name.trim().length < 2) return toast.error('Escribe el nombre comercial del negocio.'); create.mutate(); }
  return <AppShell><div className="s2-page ds-stack">
    <PageHeader eyebrow="OPERACIÓN / NEGOCIOS" title="Negocios asociados" description="Bares, comida y tiendas que venden dentro de los eventos. Aquí ves todo lo que vendieron y lo que se les liquidó. Cada negocio gestiona sus tiendas, productos, stock y ayudantes desde su propio panel." />
    <div className="ds-grid ds-grid-4">
      <Stat icon={Store} label="Negocios" value={rows.length} foot={`${totals.stores} tiendas en total`} />
      <Stat icon={BarChart3} label="Ventas con puntos" value={bob(totals.sales)} foot="Todos los eventos" tone="success" />
      <Stat icon={Landmark} label="Liquidado" value={bob(totals.paid)} tone="info" href="/admin/settlements?status=PAID" />
      <Stat icon={Landmark} label="Por liquidar" value={bob(totals.pending)} tone="warning" href="/admin/settlements" />
    </div>
    <section className="s2-panel">
      <div className="ds-card-head"><div><h2 style={{ margin: 0 }}>Registrar un negocio</h2><small className="ds-muted">Paso 1: regístralo aquí. Paso 2: en el evento, pestaña <b>Negocios</b>, asócialo y elige su representante. Paso 3: el representante arma sus tiendas, productos y stock.</small></div></div>
      <form className="ds-row" onSubmit={submit} style={{ alignItems: 'end', flexWrap: 'wrap' }}><div style={{ flex: '1 1 280px' }}><Field label="Nombre comercial" placeholder="Ej. Salteñería Don Pepe" value={name} onChange={e => setName(e.target.value)} maxLength={120} hint="Tal como lo verán los asistentes en el comprobante de compra." /></div><Button type="submit" busy={create.isPending}><Plus size={17} aria-hidden />Registrar negocio</Button></form>
    </section>
    {businesses.isLoading ? <Skeleton height={300} /> : businesses.isError ? <State type="error">No se pudieron cargar los negocios.</State> : !rows.length ? <EmptyState icon={Store} title="Todavía no hay negocios" description="Registra el primero con el formulario de arriba." /> : <div className="biz-grid">{rows.map(b => <article key={b.id} className="biz-card" data-reveal-card>
      <header><span className="biz-avatar">{b.name.slice(0, 2).toUpperCase()}</span><div><h3>{b.name}</h3><small>Desde {shortDate(b.created_at)} · {b.helpers} ayudante(s)</small></div></header>
      <div className="biz-figures"><div><small>Vendió</small><b>{bob(b.sales)}</b><span>{b.salesCount} ventas</span></div><div><small>Liquidado</small><b>{bob(b.paid)}</b></div><div><small>Por liquidar</small><b className={Number(b.pending) ? 'warn' : ''}>{bob(b.pending)}</b></div></div>
      <div className="biz-block"><small>Representantes</small><div className="biz-people">{b.representatives.length ? b.representatives.map(r => <span key={r.id} title={r.email}>{r.photo ? <img src={publicImageUrl(r.photo, 80)} alt="" /> : <UserRound size={16} />}{r.first_name} {r.last_name}</span>) : <em>Sin representante</em>}</div></div>
      <div className="biz-block"><small>Tiendas</small><div className="biz-chips">{b.stores.map(s => <span key={s.id}><Store size={13} aria-hidden />{s.name}</span>)}{!b.stores.length && <em>Aún no crea tiendas</em>}</div></div>
      <div className="biz-block"><small>Catálogo ({b.products.length})</small><div className="biz-chips">{b.products.slice(0, 6).map(p => <span key={p.id}>{p.name} · {bob(p.base_price)}</span>)}{b.products.length > 6 && <span>+{b.products.length - 6} más</span>}</div></div>
      <div className="biz-block"><small>Eventos</small><div className="biz-events">{b.events.map(e => <Link key={e.id} to={`/admin/events/${e.id}?tab=Negocios`}><Pill tone={STATUS_TONE[e.status]}>{STATUS_LABEL[e.status]}</Pill>{e.name}<ArrowRight size={14} aria-hidden /></Link>)}{!b.events.length && <em>No participa en eventos todavía</em>}</div></div>
    </article>)}</div>}
  </div></AppShell>;
}

/* ======================================================================
   Reportes comparativos
   ====================================================================== */
type SummaryRow = { id: string; name: string; status: string; start_at: string; end_at: string; location: string | null; max_capacity: number; primary_color: string | null; accent_color: string | null; tickets: number; revenue: string; pending: number; entries: number; recharges: string; sales: string; sales_count: number; refunds: string; outstanding: string; cash_diff: string; open_cash: number; settled: string; to_settle: string };
type Alert = { event: { id: string; name: string }; business: string; store: string; product: string; stock: number; threshold: number; status: string };

function csv(rows: SummaryRow[]) {
  const head = ['Evento', 'Estado', 'Inicio', 'Ciudad', 'Aforo', 'Entradas', 'Ingresos entradas (Bs)', 'Ingresos en puerta', 'Recargas (Bs)', 'Ventas (pts)', 'Nº ventas', 'Devoluciones (Bs)', 'Saldo en billeteras (pts)', 'Diferencia de cajas (Bs)', 'Liquidado (Bs)', 'Por liquidar (Bs)'];
  const lines = rows.map(r => [r.name, STATUS_LABEL[r.status] ?? r.status, shortDate(r.start_at), r.location ?? '', r.max_capacity, r.tickets, r.revenue, r.entries, r.recharges, r.sales, r.sales_count, r.refunds, r.outstanding, r.cash_diff, r.settled, r.to_settle]);
  const text = [head, ...lines].map(line => line.map(v => `"${String(v).replaceAll('"', '""')}"`).join(';')).join('\n');
  const url = URL.createObjectURL(new Blob(['﻿' + text], { type: 'text/csv;charset=utf-8' }));
  const a = Object.assign(document.createElement('a'), { href: url, download: `qpass-reporte-eventos-${new Date().toISOString().slice(0, 10)}.csv` });
  a.click(); URL.revokeObjectURL(url);
}

export function AdminReports() {
  const summary = useQuery({ queryKey: ['management', 'reports', 'events'], queryFn: () => api<{ generatedAt: string; events: SummaryRow[]; alerts: Alert[] }>('/management/reports/events') });
  const rows = summary.data?.events ?? [];
  const sum = (key: keyof SummaryRow) => rows.reduce((t, r) => t + Number(r[key] || 0), 0);
  const max = Math.max(1, ...rows.map(r => Math.max(Number(r.revenue), Number(r.recharges), Number(r.sales))));
  return <AppShell><div className="s2-page ds-stack">
    <PageHeader eyebrow="CONTROL / REPORTES" title="Reportes de todos los eventos" description={`Compara entradas, accesos, billeteras, ventas, cajas y liquidaciones de cada evento.${summary.data ? ` Actualizado ${dateTimeShort(summary.data.generatedAt)}.` : ''}`} actions={<Button variant="secondary" disabled={!rows.length} onClick={() => csv(rows)}><Download size={17} aria-hidden />Exportar CSV</Button>} />
    {summary.isLoading ? <Skeleton height={400} /> : summary.isError ? <State type="error">No se pudo generar el reporte.</State> : <>
      <div className="ds-grid ds-grid-4">
        <Stat icon={Ticket} label="Ingresos por entradas" value={bob(sum('revenue'))} foot={`${sum('tickets')} entradas aprobadas`} tone="success" />
        <Stat icon={WalletCards} label="Recargas en efectivo" value={bob(sum('recharges'))} foot={`Devoluciones ${bob(sum('refunds'))}`} tone="info" />
        <Stat icon={Store} label="Ventas de negocios" value={`${Math.round(sum('sales')).toLocaleString('es-BO')} pts`} foot={`${sum('sales_count')} compras sin efectivo`} />
        <Stat icon={Users} label="Ingresos en puerta" value={sum('entries').toLocaleString('es-BO')} foot="Accesos autorizados" tone="accent" />
      </div>
      <section className="s2-panel">
        <div className="ds-card-head"><div><h2 style={{ margin: 0 }}>Comparativo por evento</h2><small className="ds-muted">Barras en Bs: entradas, recargas y ventas</small></div><div className="rep-legend"><span className="l1">Entradas</span><span className="l2">Recargas</span><span className="l3">Ventas</span></div></div>
        <div className="rep-chart">{rows.filter(r => Number(r.revenue) + Number(r.recharges) + Number(r.sales) > 0).map(r => <div key={r.id} className="rep-row" style={eventTheme(r)}><Link to={`/admin/events/${r.id}?tab=Reportes`}>{r.name}</Link><div className="rep-bars"><i className="b1" style={{ width: `${(Number(r.revenue) / max) * 100}%` }}><em>{bob(r.revenue)}</em></i><i className="b2" style={{ width: `${(Number(r.recharges) / max) * 100}%` }}><em>{bob(r.recharges)}</em></i><i className="b3" style={{ width: `${(Number(r.sales) / max) * 100}%` }}><em>{bob(r.sales)}</em></i></div></div>)}</div>
      </section>
      <section className="s2-panel"><h2>Detalle por evento</h2><div className="ds-table-wrap"><table className="ds-table"><thead><tr><th>Evento</th><th className="num">Entradas</th><th className="num">Ingresos</th><th className="num">En puerta</th><th className="num">Recargas</th><th className="num">Ventas</th><th className="num">Devoluciones</th><th className="num">Saldo vivo</th><th className="num">Cajas</th><th className="num">Liquidaciones</th><th></th></tr></thead><tbody>{rows.map(r => <tr key={r.id}>
        <td><b>{r.name}</b><small><Pill tone={STATUS_TONE[r.status]}>{STATUS_LABEL[r.status]}</Pill> {shortDate(r.start_at)} · {r.location}</small></td>
        <td className="num">{r.tickets}<small>de {r.max_capacity}{r.pending ? ` · ${r.pending} por revisar` : ''}</small></td>
        <td className="num">{bob(r.revenue)}</td><td className="num">{r.entries}</td><td className="num">{bob(r.recharges)}</td><td className="num">{Math.round(Number(r.sales)).toLocaleString('es-BO')} pts<small>{r.sales_count} ventas</small></td>
        <td className="num">{bob(r.refunds)}</td><td className="num">{Math.round(Number(r.outstanding)).toLocaleString('es-BO')} pts</td>
        <td className="num" style={{ color: Number(r.cash_diff) < 0 ? '#ff9eac' : undefined }}>{Number(r.cash_diff) ? bob(r.cash_diff) : 'Cuadra'}<small>{r.open_cash ? `${r.open_cash} abierta(s)` : 'Sin cajas abiertas'}</small></td>
        <td className="num">{bob(r.settled)}<small>{Number(r.to_settle) ? `${bob(r.to_settle)} pendiente` : 'Al día'}</small></td>
        <td><Link className="s2-text" to={`/admin/events/${r.id}?tab=Reportes`}>Reporte <ArrowRight size={13} aria-hidden /></Link></td>
      </tr>)}</tbody></table></div></section>
      <section className="s2-panel" id="stock"><div className="ds-card-head"><div className="ds-row"><Boxes aria-hidden /><h2 style={{ margin: 0 }}>Alertas de stock</h2></div><small className="ds-muted">Eventos programados y en curso</small></div>
        {!summary.data?.alerts.length ? <EmptyState icon={Boxes} title="Todo el stock está en orden" /> : <div className="ds-table-wrap"><table className="ds-table"><thead><tr><th>Producto</th><th>Tienda</th><th>Evento</th><th className="num">Stock</th><th>Estado</th></tr></thead><tbody>{summary.data.alerts.map((a, i) => <tr key={i}><td><b>{a.product}</b><small>{a.business}</small></td><td>{a.store}</td><td>{a.event.name}</td><td className="num">{a.stock}<small>mínimo {a.threshold}</small></td><td><Pill tone={STATUS_TONE[a.status]}>{a.status === 'AGOTADO' && <AlertTriangle size={12} aria-hidden />} {STATUS_LABEL[a.status]}</Pill></td></tr>)}</tbody></table></div>}
      </section>
    </>}
  </div></AppShell>;
}

/* ======================================================================
   Equipo asignado (Personal QPass)
   ====================================================================== */
type StaffRow = { id: string; role: string; scope: string | null; status: string; canPay: boolean; activeFrom: string | null; activeUntil: string | null; days: string[]; user: { id: string; name: string; email: string; phone: string | null; lastLogin: string | null; photo: string | null }; event: { id: string; name: string; status: string; start_at: string; end_at: string }; operations: number; lastActivity: string | null };
export function StaffTeam() {
  const staff = useQuery({ queryKey: ['management', 'staff'], queryFn: () => api<StaffRow[]>('/management/staff') });
  const [filter, setFilter] = useState('ACTIVE');
  const rows = (staff.data ?? []).filter(r => filter === 'ALL' || (filter === 'ACTIVE' ? ['PROGRAMADO', 'ACTIVO'].includes(r.event.status) : r.event.status === 'FINALIZADO'));
  if (staff.isLoading) return <Skeleton height={200} />;
  return <div className="ds-stack">
    <div className="ds-tabs" role="tablist">{[['ACTIVE', 'Eventos próximos y en curso'], ['DONE', 'Eventos finalizados'], ['ALL', 'Todo']].map(([v, l]) => <button key={v} type="button" role="tab" aria-selected={filter === v} className={filter === v ? 'active' : ''} onClick={() => setFilter(v)}>{l}</button>)}</div>
    {!rows.length ? <EmptyState icon={Users} title="Sin personal en este filtro" /> : <div className="ds-table-wrap"><table className="ds-table"><thead><tr><th>Persona</th><th>Rol</th><th>Evento</th><th>Horario</th><th className="num">Operaciones</th><th>Última actividad</th></tr></thead><tbody>{rows.map(r => <tr key={r.id}>
      <td><div className="staff-person">{r.user.photo ? <img src={publicImageUrl(r.user.photo, 80)} alt="" /> : <span>{r.user.name[0]}</span>}<div><b>{r.user.name}</b><small>{r.user.email}</small></div></div></td>
      <td>{roleLabel(r.role, r.scope)}{r.canPay && <small>Autorizado a pagar liquidaciones</small>}</td>
      <td><Link className="s2-text" to={`/admin/events/${r.event.id}?tab=Personal`}>{r.event.name}</Link><small><Pill tone={STATUS_TONE[r.event.status]}>{STATUS_LABEL[r.event.status]}</Pill></small></td>
      <td>{r.activeFrom || r.activeUntil ? <small>Personalizado{r.activeUntil ? ` hasta ${dateTimeShort(r.activeUntil)}` : ''}</small> : <small>Automático por rol</small>}{r.days.length ? <small>Solo: {r.days.join(', ')}</small> : <small>Todas las jornadas</small>}</td>
      <td className="num">{r.operations.toLocaleString('es-BO')}</td>
      <td>{r.lastActivity ? dateTimeShort(r.lastActivity) : '—'}</td>
    </tr>)}</tbody></table></div>}
  </div>;
}
