import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Camera, CheckCircle2, Minus, Plus } from 'lucide-react';
import { useState } from 'react';
import { toast } from 'sonner';
import { useCurrentUser } from '../api/queries';
import { api } from '../api/client';
import AppShell from '../components/AppShell';
import { Button, Field, State } from '../components/ui';

type Store = { id: string; name: string };
type Product = { id: string; name: string; description: string | null; price: string };
type SalePreview = { user: { firstName: string; lastName: string; photoUrl: string | null }; availableBalance: string; total: string; sufficientBalance: boolean; items: Array<{ productId: string; name: string; quantity: number; unitPrice: string; subtotal: string }> };
const money = (value: string) => new Intl.NumberFormat('es-BO', { style: 'currency', currency: 'BOB' }).format(Number(value));
export default function QrSalePage() {
  const session = useCurrentUser();
  const eventId = session.data?.currentAssignment?.events.id;
  const client = useQueryClient();
  const [storeId, setStoreId] = useState('');
  const [token, setToken] = useState('');
  const [quantities, setQuantities] = useState<Record<string, number>>({});
  const [preview, setPreview] = useState<SalePreview | null>(null);
  const [requestId, setRequestId] = useState('');
  const stores = useQuery({ queryKey: ['sale-stores', eventId], enabled: !!eventId, queryFn: () => api<Store[]>(`/business/events/${eventId}/sales/stores`) });
  const selectedStore = storeId || stores.data?.[0]?.id || '';
  const products = useQuery({ queryKey: ['sale-products', eventId, selectedStore], enabled: !!eventId && !!selectedStore, queryFn: () => api<Product[]>(`/business/events/${eventId}/sales/stores/${selectedStore}/products`) });
  const items = Object.entries(quantities).filter(([, quantity]) => quantity > 0).map(([productId, quantity]) => ({ productId, quantity }));
  const payload = () => ({ token: token.trim(), storeId: selectedStore, items });
  const inspect = useMutation({ mutationFn: () => api<SalePreview>(`/business/events/${eventId}/sales/preview`, { method: 'POST', body: JSON.stringify(payload()) }), onSuccess: (data) => { setPreview(data); setRequestId(crypto.randomUUID()); }, onError: (error: Error) => { setPreview(null); toast.error(error.message || 'No se pudo validar la compra.'); } });
  const confirm = useMutation({ mutationFn: () => api<{ saleId: string; duplicate: boolean }>(`/business/events/${eventId}/sales/confirm`, { method: 'POST', body: JSON.stringify({ ...payload(), requestId }) }), onSuccess: (data) => { toast.success(data.duplicate ? 'La compra ya estaba registrada.' : `Venta #${data.saleId} confirmada.`); setPreview(null); setToken(''); setQuantities({}); setRequestId(''); client.invalidateQueries({ queryKey: ['sale-history'] }); }, onError: (error: Error) => toast.error(error.message || 'No se pudo confirmar la compra.') });
  function change(productId: string, amount: number) { setPreview(null); setQuantities(current => ({ ...current, [productId]: Math.max(0, (current[productId] || 0) + amount) })); }

  return <AppShell><main className="my-tickets-page"><header><span>VENTAS DEL EVENTO</span><h1>Compra mediante QR</h1><p>Escanea el QR, revisa la identidad y el total, y confirma el cobro desde el saldo disponible.</p></header>
    {!eventId ? <State type="error">Selecciona una asignación de Negocio para continuar.</State> : stores.isLoading ? <State/> : stores.isError ? <State type="error">No se pudieron consultar las tiendas.</State> : !stores.data?.length ? <State type="empty">No hay tiendas asignadas a tu negocio en este evento.</State> : <>
      <label className="field"><span>Tienda</span><select value={selectedStore} onChange={event => { setStoreId(event.target.value); setQuantities({}); setPreview(null); }} required>{stores.data.map(store => <option key={store.id} value={store.id}>{store.name}</option>)}</select></label>
      {products.isLoading ? <State/> : products.isError ? <State type="error">No se pudieron cargar los productos de esta tienda.</State> : <div className="my-ticket-grid">{products.data?.map(product => <article className="my-ticket-card" key={product.id}><div className="my-ticket-body"><h2>{product.name}</h2><strong>{money(product.price)}</strong>{product.description && <p>{product.description}</p>}<div style={{ display: 'flex', alignItems: 'center', gap: 12 }}><Button type="button" onClick={() => change(product.id, -1)} aria-label={`Quitar ${product.name}`}><Minus size={16}/></Button><b>{quantities[product.id] || 0}</b><Button type="button" onClick={() => change(product.id, 1)} aria-label={`Agregar ${product.name}`}><Plus size={16}/></Button></div></div></article>)}</div>}
      <form className="auth-form" style={{ maxWidth: 600, marginTop: 24 }} onSubmit={event => { event.preventDefault(); if (!items.length) return toast.error('Agrega al menos un producto.'); setPreview(null); inspect.mutate(); }}>
        <Field label="QR del usuario" required value={token} onChange={event => { setToken(event.target.value); setPreview(null); }} placeholder="Escanea con lector QR conectado" />
        <Button type="submit" busy={inspect.isPending}><Camera size={17}/> Verificar usuario y total</Button>
      </form>
      {preview && <section className="my-ticket-card" style={{ padding: 24, marginTop: 24 }}><div style={{ display: 'flex', alignItems: 'center', gap: 16 }}>{preview.user.photoUrl && <img src={preview.user.photoUrl} alt="Fotografía del usuario" style={{ width: 72, height: 72, borderRadius: '50%', objectFit: 'cover' }}/>}<div><span>BENEFICIARIO</span><h2>{preview.user.firstName} {preview.user.lastName}</h2></div></div>
        <p>Saldo disponible: <strong>{money(preview.availableBalance)}</strong></p><h2>Total: {money(preview.total)}</h2>{preview.items.map(item => <p key={item.productId}>{item.quantity} × {item.name} = {money(item.subtotal)}</p>)}
        {!preview.sufficientBalance && <State type="error">Saldo insuficiente para esta compra.</State>}
        <Button type="button" disabled={!preview.sufficientBalance || !requestId} busy={confirm.isPending} onClick={() => confirm.mutate()}><CheckCircle2 size={17}/> Confirmar compra</Button>
      </section>}
    </>}
  </main></AppShell>;
}
