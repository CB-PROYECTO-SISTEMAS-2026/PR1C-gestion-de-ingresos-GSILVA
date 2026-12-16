import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { api } from '../api/client';
import { dateTime, points } from '../api/format';
import { useHelpers, useProducts, type Business } from '../api/sprint3';
import { State } from '../components/ui';

type Sale = { id: string; total: string; created_at: string; stores: { id: string; name: string }; users_sales_helper_idTousers: { id: string; first_name: string; last_name: string }; sale_items: { quantity: number; unit_price_snapshot: string; subtotal: string; products: { id: string; name: string } }[] };
type Group = { store_id?: string; helper_id?: string; product_id?: string; total?: string | null; subtotal?: string | null; quantity?: number | null; count?: number };
type Metrics = { total: string; count: number; stores: Group[]; helpers: Group[]; products: Group[] };

export default function BusinessSales({ eventId, business }: { eventId: string; business: Business }) {
  const businessId = business.business_id;
  const [storeId, setStoreId] = useState('');
  // Las ventas se muestran de a 20 para que la página no se vuelva interminable en eventos grandes.
  const [shown, setShown] = useState(20);
  const suffix = storeId ? `?storeId=${storeId}` : '';
  const sales = useQuery({ queryKey: ['business', eventId, businessId, 'sales', storeId], queryFn: () => api<Sale[]>(`/business/events/${eventId}/businesses/${businessId}/sales${suffix}`) });
  const metrics = useQuery({ queryKey: ['business', eventId, businessId, 'metrics', storeId], queryFn: () => api<Metrics>(`/business/events/${eventId}/businesses/${businessId}/sales/metrics${suffix}`) });
  const helpers = useHelpers(eventId, businessId);
  const products = useProducts(eventId, businessId);
  const helperName = (id?: string) => { const row = helpers.data?.find(item => item.user_id === id); return row ? `${row.users.first_name} ${row.users.last_name}` : `Ayudante #${id}`; };
  const storeName = (id?: string) => business.businesses.stores.find(item => item.id === id)?.name || `Tienda #${id}`;
  const productName = (id?: string) => products.data?.find(item => item.id === id)?.name || `Producto #${id}`;
  return <div className="s2-stack"><label className="s2-field s3-business-select"><span>Filtrar tienda</span><select value={storeId} onChange={event => setStoreId(event.target.value)}><option value="">Todas las tiendas</option>{business.businesses.stores.map(store => <option value={store.id} key={store.id}>{store.name}</option>)}</select></label>
    <section className="s2-panel"><h2>Métricas de ventas</h2>{metrics.isLoading ? <State /> : metrics.isError ? <State type="error">No se pudieron cargar las métricas.</State> : metrics.data && <><div className="s3-balance-line"><span>Total vendido</span><b>{points(metrics.data.total)} pts · {metrics.data.count} ventas</b></div><div className="s3-metrics-grid"><div><h3>Por tienda</h3>{metrics.data.stores.map(row => <p key={row.store_id}>{storeName(row.store_id)}: <b>{points(row.total || '0')} pts</b></p>)}</div><div><h3>Por producto</h3>{metrics.data.products.map(row => <p key={row.product_id}>{productName(row.product_id)}: <b>{row.quantity || 0} uds · {points(row.subtotal || '0')} pts</b></p>)}</div><div><h3>Por ayudante</h3>{metrics.data.helpers.map(row => <p key={row.helper_id}>{helperName(row.helper_id)}: <b>{points(row.total || '0')} pts</b></p>)}</div></div></>}</section>
    <section className="s2-panel"><h2>Últimas ventas</h2>{sales.isLoading ? <State /> : sales.isError ? <State type="error">No se pudo cargar el historial.</State> : !sales.data?.length ? <State type="empty">Todavía no hay ventas.</State> : <><div className="s3-sales-list">{sales.data.slice(0, shown).map(sale => <article key={sale.id}><div><strong>Venta #{sale.id}</strong><small>{dateTime(sale.created_at)} · {sale.stores.name} · {sale.users_sales_helper_idTousers.first_name} {sale.users_sales_helper_idTousers.last_name}</small><small>{sale.sale_items.map(item => `${item.products.name} × ${item.quantity} (${points(item.unit_price_snapshot)} pts)`).join(' · ')}</small></div><b>{points(sale.total)} pts</b></article>)}</div>{sales.data.length > shown && <button type="button" className="s2-outline" style={{ marginTop: 14 }} onClick={() => setShown(n => n + 40)}>Mostrar más ({sales.data.length - shown} restantes)</button>}</>}</section>
  </div>;
}
