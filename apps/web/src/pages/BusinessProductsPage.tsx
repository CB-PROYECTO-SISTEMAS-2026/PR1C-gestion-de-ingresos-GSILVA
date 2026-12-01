import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Pencil, Plus, Trash2 } from 'lucide-react';
import { FormEvent, useState } from 'react';
import { toast } from 'sonner';
import { useCurrentUser } from '../api/queries';
import { api } from '../api/client';
import AppShell from '../components/AppShell';
import { Button, Field, State } from '../components/ui';

type Product = { id: string; business_id: string; name: string; base_price: string; description: string | null; businesses: { id: string; name: string } };
type Inventory = { businesses: Array<{ id: string; name: string }>; products: Product[] };
export default function BusinessProductsPage() {
  const session = useCurrentUser();
  const eventId = session.data?.currentAssignment?.events.id;
  const client = useQueryClient();
  const key = ['business-products', eventId];
  const inventory = useQuery({ queryKey: key, enabled: !!eventId, queryFn: () => api<Inventory>(`/business/events/${eventId}/products`) });
  const [productId, setProductId] = useState('');
  const [businessId, setBusinessId] = useState('');
  const [name, setName] = useState('');
  const [price, setPrice] = useState('');
  const [description, setDescription] = useState('');
  const reset = () => { setProductId(''); setBusinessId(''); setName(''); setPrice(''); setDescription(''); };
  const save = useMutation({ mutationFn: () => api(`/business/events/${eventId}/products${productId ? `/${productId}` : ''}`, { method: productId ? 'PATCH' : 'POST', body: JSON.stringify(productId ? { name, basePrice: Number(price), description } : { businessId: businessId || inventory.data?.businesses[0]?.id, name, basePrice: Number(price), description }) }), onSuccess: () => { toast.success(productId ? 'Producto actualizado.' : 'Producto creado.'); reset(); client.invalidateQueries({ queryKey: key }); }, onError: (error: Error) => toast.error(error.message || 'No se pudo guardar el producto.') });
  const remove = useMutation({ mutationFn: (id: string) => api(`/business/events/${eventId}/products/${id}`, { method: 'DELETE' }), onSuccess: () => { toast.success('Producto eliminado.'); client.invalidateQueries({ queryKey: key }); }, onError: (error: Error) => toast.error(error.message || 'No se pudo eliminar el producto.') });
  function submit(event: FormEvent) { event.preventDefault(); save.mutate(); }
  function edit(product: Product) { setProductId(product.id); setBusinessId(product.business_id); setName(product.name); setPrice(product.base_price); setDescription(product.description || ''); }
  return <AppShell><main className="my-tickets-page"><header><span>NEGOCIO DEL EVENTO</span><h1>Productos y precios</h1><p>Administra el catálogo de los negocios asociados a tu asignación.</p></header>
    {!eventId ? <State type="error">Selecciona una asignación de Negocio para continuar.</State> : inventory.isLoading ? <State /> : inventory.isError ? <State type="error">No se pudo cargar el catálogo del evento.</State> : inventory.data ? <>
      <form className="auth-form" style={{ maxWidth: 600, marginBottom: 32 }} onSubmit={submit}>
        <h2>{productId ? 'Editar producto' : 'Agregar producto'}</h2>
        {!productId && inventory.data.businesses.length > 1 && <label className="field"><span>Negocio</span><select required value={businessId || inventory.data.businesses[0].id} onChange={event => setBusinessId(event.target.value)}>{inventory.data.businesses.map(business => <option key={business.id} value={business.id}>{business.name}</option>)}</select></label>}
        <Field label="Nombre" required minLength={2} maxLength={120} value={name} onChange={event => setName(event.target.value)} />
        <Field label="Precio (Bs)" type="number" required min="0.01" max="1000000" step="0.01" value={price} onChange={event => setPrice(event.target.value)} />
        <label className="field"><span>Descripción</span><textarea maxLength={1000} value={description} onChange={event => setDescription(event.target.value)} /></label>
        <div style={{ display: 'flex', gap: 12 }}><Button type="submit" busy={save.isPending}>{productId ? <Pencil size={16} /> : <Plus size={16} />}{productId ? 'Guardar cambios' : 'Agregar producto'}</Button>{productId && <Button type="button" onClick={reset}>Cancelar</Button>}</div>
      </form>
      {!inventory.data.products.length ? <State type="empty">Tu negocio aún no tiene productos para este evento.</State> : <div className="my-ticket-grid">{inventory.data.products.map(product => <article className="my-ticket-card" key={product.id}><div className="my-ticket-body"><span>{product.businesses.name}</span><h2>{product.name}</h2><strong>Bs {product.base_price}</strong>{product.description && <p>{product.description}</p>}<div style={{ display: 'flex', gap: 12 }}><Button type="button" onClick={() => edit(product)}><Pencil size={16} />Editar</Button><Button type="button" onClick={() => remove.mutate(product.id)} busy={remove.isPending}><Trash2 size={16} />Eliminar</Button></div></div></article>)}</div>}
    </> : null}
  </main></AppShell>;
}
