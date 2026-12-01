import { useQuery } from '@tanstack/react-query';
import { Minus, Plus, ShoppingCart } from 'lucide-react';
import { useMemo, useState } from 'react';
import { useCurrentUser } from '../api/queries';
import { api } from '../api/client';
import AppShell from '../components/AppShell';
import { Button, State } from '../components/ui';

type Store = { id: string; name: string; products: Array<{ id: string; name: string; description: string | null; price: string }> };
const money = (amount: number) => new Intl.NumberFormat('es-BO', { style: 'currency', currency: 'BOB' }).format(amount);
export default function HelperCartPage() {
  const session = useCurrentUser();
  const eventId = session.data?.currentAssignment?.events.id;
  const [quantities, setQuantities] = useState<Record<string, number>>({});
  const catalog = useQuery({ queryKey: ['helper-store-products', eventId], enabled: !!eventId, queryFn: () => api<Store[]>(`/helper/events/${eventId}/products`) });
  const selected = useMemo(() => catalog.data?.flatMap(store => store.products.map(product => ({ ...product, storeName: store.name, quantity: quantities[product.id] || 0 }))).filter(product => product.quantity > 0) || [], [catalog.data, quantities]);
  const total = selected.reduce((sum, product) => sum + Number(product.price) * product.quantity, 0);
  function change(productId: string, delta: number) { setQuantities(current => ({ ...current, [productId]: Math.max(0, (current[productId] || 0) + delta) })); }
  return <AppShell><main className="my-tickets-page"><header><span>VENTAS DEL EVENTO</span><h1>Carrito de venta</h1><p>Selecciona productos de tus tiendas asignadas. El total se calcula con los precios vigentes.</p></header>
    {!eventId ? <State type="error">Selecciona una asignación de Ayudante para continuar.</State> : catalog.isLoading ? <State/> : catalog.isError ? <State type="error">No se pudieron cargar los productos de tus tiendas.</State> : !catalog.data?.some(store => store.products.length) ? <State type="empty">No hay productos disponibles en tus tiendas.</State> : <>
      {catalog.data.map(store => <section key={store.id} style={{ marginBottom: 28 }}><h2>{store.name}</h2><div className="my-ticket-grid">{store.products.map(product => <article className="my-ticket-card" key={product.id}><div className="my-ticket-body"><span>{store.name}</span><h2>{product.name}</h2><strong>{money(Number(product.price))}</strong>{product.description && <p>{product.description}</p>}<div style={{ display: 'flex', alignItems: 'center', gap: 14 }}><Button type="button" onClick={() => change(product.id, -1)} aria-label={`Quitar ${product.name}`}><Minus size={16}/></Button><b>{quantities[product.id] || 0}</b><Button type="button" onClick={() => change(product.id, 1)} aria-label={`Agregar ${product.name}`}><Plus size={16}/></Button></div></div></article>)}</div></section>)}
      <section className="my-ticket-card" style={{ padding: 24 }}><h2><ShoppingCart size={20}/> Carrito</h2>{selected.length ? <>{selected.map(item => <p key={item.id}>{item.quantity} × {item.name} · {item.storeName} = {money(Number(item.price) * item.quantity)}</p>)}<strong>Total: {money(total)}</strong></> : <p>Agrega productos para calcular el total.</p>}</section>
    </>}
  </main></AppShell>;
}
