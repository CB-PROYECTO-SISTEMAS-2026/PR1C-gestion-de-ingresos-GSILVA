import { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Minus, Plus, ScanLine, ShoppingCart, Store } from 'lucide-react';
import { toast } from 'sonner';
import { api, ApiError } from '../api/client';
import { points } from '../api/format';
import { useCurrentUser } from '../api/queries';
import AppShell from '../components/AppShell';
import QrScanner from '../components/QrScanner';
import OperationGate from '../components/OperationGate';
import { Button, Callout, EmptyState, PageHeader, Pill, SelectField, State } from '../components/ui';
import { dateTimeShort, STATUS_LABEL, STATUS_TONE } from '../api/ops';

type StoreAssignment = { event_id: string; store_id: string; events: { name: string }; stores: { name: string; businesses?: { name: string } } };
type Product = { id: string; name: string; description: string | null; price: string; stockStatus?: 'SIN_CONTROL' | 'DISPONIBLE' | 'STOCK_BAJO' | 'AGOTADO'; stock?: number | null };
type MySales = { total: string; count: number; sales: { id: string; total: string; created_at: string; sale_items: { quantity: number; products: { name: string } }[] }[] };
type Preview = { name: string; photoUrl: string | null; balance: string; total: string; items: { name: string; quantity: number; price: string; subtotal: string }[]; enough?: boolean; expired?: boolean; stockIssue?: string | null };
type SaleResult = { saleId: string; total: string; balance: string; repeated: boolean };
const error = (value: unknown) => value instanceof ApiError ? value.message : 'No se pudo completar el cobro.';

/**
 * Cobro del ayudante: tienda del evento de trabajo → carrito → QR del cliente → foto y saldo de la billetera de ESE
 * evento → confirmación. El servidor recalcula precios, valida stock y saldo y registra todo en una sola transacción.
 */
export default function HelperSales() {
  const qc = useQueryClient();
  const { data: session } = useCurrentUser();
  const eventId = session?.currentAssignment?.role === 'HELPER' ? session.currentAssignment.events.id : '';
  const stores = useQuery({ queryKey: ['commerce', 'stores'], queryFn: () => api<StoreAssignment[]>('/commerce/stores') });
  // Solo las tiendas del evento de trabajo actual: un ayudante nunca cobra en otro evento desde esta pantalla.
  const eventStores = (stores.data ?? []).filter(row => row.event_id === eventId);
  const [selected, setSelected] = useState('');
  const assignment = eventStores.find(row => row.store_id === selected) ?? eventStores[0];
  const storeId = assignment?.store_id || '';
  const products = useQuery({ queryKey: ['commerce', eventId, storeId, 'products'], queryFn: () => api<Product[]>(`/commerce/events/${eventId}/stores/${storeId}/products`), enabled: !!assignment });
  const [cart, setCart] = useState<Record<string, number>>({});
  const [token, setToken] = useState('');
  const [preview, setPreview] = useState<Preview>();
  const [result, setResult] = useState<SaleResult>();
  const [operationKey, setOperationKey] = useState('');
  const [identityChecked, setIdentityChecked] = useState(false);
  const lines = Object.entries(cart).filter(([, quantity]) => quantity > 0).map(([productId, quantity]) => ({ productId, quantity }));
  const estimated = String((products.data || []).reduce((sum, product) => sum + Number(product.price) * (cart[product.id] || 0), 0));
  const previewMutation = useMutation({ mutationFn: (value: string) => api<Preview>(`/commerce/events/${eventId}/stores/${storeId}/preview`, { method: 'POST', body: JSON.stringify({ token: value, lines, operationKey: operationKey || crypto.randomUUID() }) }) });
  const saleMutation = useMutation({ mutationFn: (key: string) => api<SaleResult>(`/commerce/events/${eventId}/stores/${storeId}/sales`, { method: 'POST', body: JSON.stringify({ token, lines, operationKey: key }) }), onSuccess: () => { void qc.invalidateQueries({ queryKey: ['wallet'] }); void qc.invalidateQueries({ queryKey: ['commerce', eventId, storeId] }); } });
  const mySales = useQuery({ queryKey: ['commerce', eventId, storeId, 'my-sales'], queryFn: () => api<MySales>(`/commerce/events/${eventId}/stores/${storeId}/my-sales`), enabled: !!assignment });

  function clearSale() { setToken(''); setPreview(undefined); setResult(undefined); setIdentityChecked(false); setOperationKey(''); }
  function changeQuantity(productId: string, quantity: number) {
    setCart(current => ({ ...current, [productId]: Math.max(0, Math.min(100, quantity)) }));
    setPreview(undefined); setResult(undefined); setOperationKey(''); setIdentityChecked(false);
  }
  function changeStore(value: string) { setSelected(value); setCart({}); clearSale(); }
  async function scan(value: string) {
    if (!lines.length || !storeId) return;
    setToken(value.trim()); setPreview(undefined); setResult(undefined); setIdentityChecked(false); setOperationKey('');
    try { setPreview(await previewMutation.mutateAsync(value.trim())); }
    catch (err) { toast.error(error(err)); }
  }
  async function confirm() {
    if (!preview || !identityChecked || saleMutation.isPending) return;
    const key = operationKey || crypto.randomUUID(); setOperationKey(key);
    try { const saved = await saleMutation.mutateAsync(key); setResult(saved); toast.success(saved.repeated ? 'Esta venta ya estaba registrada.' : 'Compra registrada.'); }
    catch (err) { toast.error(error(err)); }
  }
  const blocked = !!preview && (!!preview.stockIssue || preview.enough === false || !!preview.expired);

  return <AppShell><div className="s2-page s3-operator ds-stack">
    <PageHeader eyebrow="AYUDANTE / VENTAS" title="Cobrar con puntos" description={assignment ? `${assignment.events.name} · ${assignment.stores.name}` : 'Arma el carrito, escanea el QR del cliente y verifica su foto antes de cobrar.'} />
    {stores.isLoading ? <State /> : stores.isError ? <State type="error">No se pudieron cargar tus tiendas.</State> : !assignment ? <EmptyState icon={Store} title="No tienes una tienda asignada en este evento" description="Tu negocio debe asignarte a una tienda." /> : <OperationGate>
      {eventStores.length > 1 && <SelectField label="Tienda" value={storeId} onChange={event => changeStore(event.target.value)}>{eventStores.map(row => <option key={row.store_id} value={row.store_id}>{row.stores.name}</option>)}</SelectField>}
      <div className="s3-operator-grid">
        <section className="s2-panel"><h2>1. Carrito</h2>
          {products.isLoading ? <State /> : products.isError ? <State type="error">No se pudieron cargar los productos.</State> : !products.data?.length ? <EmptyState icon={ShoppingCart} title="No hay productos habilitados" description="El negocio debe habilitar productos para esta tienda." /> : <div className="s3-cart-list">{products.data.map(product => {
            const soldOut = product.stockStatus === 'AGOTADO';
            const atLimit = product.stock != null && (cart[product.id] || 0) >= product.stock;
            return <div key={product.id} className={`s3-cart-row${soldOut ? ' is-disabled' : ''}`}>
              <div><strong>{product.name}</strong><small>{points(product.price)} pts{product.description ? ` · ${product.description}` : ''}</small>{product.stockStatus && product.stockStatus !== 'SIN_CONTROL' && product.stockStatus !== 'DISPONIBLE' && <Pill tone={STATUS_TONE[product.stockStatus]}>{STATUS_LABEL[product.stockStatus]}{product.stock ? ` · quedan ${product.stock}` : ''}</Pill>}</div>
              <div className="qty-stepper"><Button variant="secondary" size="sm" disabled={!cart[product.id]} onClick={() => changeQuantity(product.id, (cart[product.id] || 0) - 1)} aria-label={`Quitar ${product.name}`}><Minus size={15} aria-hidden /></Button><b aria-live="polite">{cart[product.id] || 0}</b><Button variant="secondary" size="sm" disabled={soldOut || atLimit} onClick={() => changeQuantity(product.id, (cart[product.id] || 0) + 1)} aria-label={`Agregar ${product.name}`}><Plus size={15} aria-hidden /></Button></div>
            </div>;
          })}</div>}
          <div className="s3-balance-line"><span>Total estimado</span><b>{points(estimated)} pts</b></div>
          <p className="ds-muted ds-small">El precio final lo recalcula el servidor al confirmar.</p>
        </section>
        <section className="s2-panel"><h2>2. QR e identidad</h2>
          {!lines.length ? <EmptyState icon={ScanLine} title="Agrega productos al carrito para continuar" /> : <div className="ds-stack">
            <QrScanner onScan={value => void scan(value)} />
            <label className="s2-field"><span>Código del QR de acceso</span><input value={token} onChange={event => { setToken(event.target.value); setPreview(undefined); setResult(undefined); }} autoComplete="off" placeholder="Escanea o pega el código" /></label>
            <Button variant="secondary" busy={previewMutation.isPending} disabled={!token.trim()} onClick={() => void scan(token)}>Verificar QR y saldo</Button>
          </div>}
          {preview && <div className="s3-checkout-person ds-stack">
            <div className="ds-person">{preview.photoUrl ? <img src={preview.photoUrl} alt={`Foto de ${preview.name}`} /> : <span className="ds-avatar-fallback">{preview.name[0]}</span>}<div><strong>{preview.name}</strong><small>Compara la foto con la persona antes de cobrar.</small></div></div>
            {!preview.photoUrl && <Callout tone="warning">Esta cuenta no tiene fotografía de perfil. Verifica su identidad antes de continuar.</Callout>}
            <div className="s3-balance-line"><span>Saldo en este evento</span><b>{points(preview.balance)} pts</b></div>
            <div className="s3-balance-line"><span>Total a cobrar</span><b>{points(preview.total)} pts</b></div>
            {preview.stockIssue && <Callout tone="danger" title="Stock insuficiente">{preview.stockIssue}</Callout>}
            {preview.enough === false && <Callout tone="danger" title="Saldo insuficiente">El saldo de la billetera de este evento no cubre el total. Ajusta el carrito o pide una recarga.</Callout>}
            {preview.expired && <Callout tone="danger" title="Puntos vencidos">Esta billetera ya no admite compras.</Callout>}
            {!result && <><label className="s2-check"><input type="checkbox" checked={identityChecked} onChange={event => setIdentityChecked(event.target.checked)} /> Verifiqué visualmente la identidad de la persona.</label>
              <Button block size="lg" busy={saleMutation.isPending} disabled={!identityChecked || blocked} onClick={() => void confirm()}>{`Confirmar compra de ${points(preview.total)} pts`}</Button></>}
            {result && <div className="s3-result"><Callout tone="success" title={`Venta #${result.saleId} registrada`}>Saldo restante: {points(result.balance)} pts.</Callout><Button variant="secondary" size="sm" onClick={() => { setCart({}); clearSale(); }}>Nueva venta</Button></div>}
          </div>}
        </section>
      </div>
      <section className="s2-panel"><div className="ds-card-head"><h2 style={{ margin: 0 }}>Mis ventas en esta tienda</h2>{mySales.data && <Pill tone="success">{mySales.data.count} ventas · {points(mySales.data.total)} pts</Pill>}</div>{!mySales.data?.sales?.length ? <p className="ds-muted">Todavía no registraste ventas en esta tienda.</p> : <div className="s3-sales-list">{mySales.data.sales.map(sale => <article key={sale.id}><div><strong>Venta #{sale.id}</strong><small>{dateTimeShort(sale.created_at)} · {sale.sale_items.map(item => `${item.products.name} × ${item.quantity}`).join(' · ')}</small></div><b>{points(sale.total)} pts</b></article>)}</div>}</section>
    </OperationGate>}
  </div></AppShell>;
}
