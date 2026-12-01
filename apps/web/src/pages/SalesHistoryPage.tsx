import { useQuery } from '@tanstack/react-query';
import { BarChart3, ClipboardList } from 'lucide-react';
import { useCurrentUser } from '../api/queries';
import { api } from '../api/client';
import AppShell from '../components/AppShell';
import { State } from '../components/ui';

type Metric = { id: string; name: string; saleCount: number; quantity: number; total: string };
type Report = { summary: { saleCount: number; total: string }; byBusiness: Metric[]; byStore: Metric[]; byProduct: Metric[]; byHelper: Metric[]; history: Array<{ id: string; total: string; createdAt: string; business: { name: string }; store: { name: string }; helper: { first_name: string; last_name: string }; items: Array<{ product: { name: string }; quantity: number; subtotal: string }> }> };
const money = (value: string) => new Intl.NumberFormat('es-BO', { style: 'currency', currency: 'BOB' }).format(Number(value));
function Breakdown({ title, rows }: { title: string; rows: Metric[] }) { return <section className="my-ticket-card" style={{ padding: 20 }}><h2>{title}</h2>{rows.length ? <div style={{ overflowX: 'auto' }}><table><thead><tr><th>Nombre</th><th>Ventas</th><th>Unidades</th><th>Total</th></tr></thead><tbody>{rows.map(row => <tr key={row.id}><td>{row.name}</td><td>{row.saleCount}</td><td>{row.quantity}</td><td>{money(row.total)}</td></tr>)}</tbody></table></div> : <p>Sin ventas registradas.</p>}</section>; }
export default function SalesHistoryPage() {
  const session = useCurrentUser();
  const eventId = session.data?.currentAssignment?.events.id;
  const report = useQuery({ queryKey: ['sales-history', eventId], enabled: !!eventId, queryFn: () => api<Report>(`/sales/events/${eventId}/report`) });
  return <AppShell><main className="my-tickets-page"><header><span>ANÁLISIS DEL EVENTO</span><h1>Historial y métricas de ventas</h1><p>Consulta los movimientos confirmados por negocio, tienda, producto y ayudante.</p></header>
    {!eventId ? <State type="error">Selecciona una asignación de Negocio para consultar el evento.</State> : report.isLoading ? <State/> : report.isError ? <State type="error">No se pudo cargar el historial de ventas.</State> : report.data ? <>
      <section className="my-ticket-grid"><article className="my-ticket-card"><div className="my-ticket-body"><span><ClipboardList size={16}/> VENTAS CONFIRMADAS</span><h2>{report.data.summary.saleCount}</h2></div></article><article className="my-ticket-card"><div className="my-ticket-body"><span><BarChart3 size={16}/> TOTAL VENDIDO</span><h2>{money(report.data.summary.total)}</h2></div></article></section>
      <Breakdown title="Por negocio" rows={report.data.byBusiness}/><Breakdown title="Por tienda" rows={report.data.byStore}/><Breakdown title="Por producto" rows={report.data.byProduct}/><Breakdown title="Por ayudante" rows={report.data.byHelper}/>
      <section><h2>Ventas recientes</h2>{report.data.history.length ? <div className="my-ticket-grid">{report.data.history.map(sale => <article className="my-ticket-card" key={sale.id}><div className="my-ticket-body"><span>VENTA #{sale.id} · {sale.business.name}</span><h2>{money(sale.total)}</h2><p>{sale.store.name} · {sale.helper.first_name} {sale.helper.last_name}</p><small>{new Intl.DateTimeFormat('es-BO', { dateStyle: 'medium', timeStyle: 'short' }).format(new Date(sale.createdAt))}</small>{sale.items.map((item,index) => <p key={`${sale.id}-${index}`}>{item.quantity} × {item.product.name} · {money(item.subtotal)}</p>)}</div></article>)}</div> : <State type="empty">Todavía no hay ventas registradas.</State>}</section>
    </> : null}
  </main></AppShell>;
}
