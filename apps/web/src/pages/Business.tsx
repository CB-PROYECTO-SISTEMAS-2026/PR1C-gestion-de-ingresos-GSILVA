import { useState, type FormEvent } from 'react';
import { Link } from 'react-router-dom';
import { toast } from 'sonner';
import { ApiError } from '../api/client';
import { useCurrentUser } from '../api/queries';
import { useAssignHelper, useBusinesses, useCreateStore, useDeactivateHelper, useHelperCandidates, useHelpers, useMoveHelper, useProducts, useSaveProduct, useStoreProduct, useUpdateStore, type Business, type Product } from '../api/sprint3';
import AppShell from '../components/AppShell';
import { State } from '../components/ui';
import { dateTime, points } from '../api/format';
import BusinessSales from './BusinessSales';
import { HelperInvitations, InventoryPanel, SettlementsPanel } from './BusinessOps';
import { CalendarDays, Landmark, ReceiptText, Store, Users } from 'lucide-react';
import { bob, pts, STATUS_LABEL, STATUS_TONE, useBusinessOverview } from '../api/ops';
import { Callout, EmptyState, PageHeader, Pill, Stat } from '../components/ui';

const errorMessage = (error: unknown) => error instanceof ApiError ? error.message : 'No se pudo completar la operación.';

function StoresPanel({ eventId, business }: { eventId: string; business: Business }) {
  const [name, setName] = useState('');
  const [edits, setEdits] = useState<Record<string, string>>({});
  const create = useCreateStore(eventId, business.business_id);
  const update = useUpdateStore(eventId, business.business_id);
  async function add(event: FormEvent) { event.preventDefault(); try { await create.mutateAsync(name); setName(''); toast.success('Tienda creada.'); } catch (error) { toast.error(errorMessage(error)); } }
  async function change(storeId: string, data: { name?: string; isActive?: boolean }) { try { await update.mutateAsync({ storeId, ...data }); toast.success('Tienda actualizada.'); } catch (error) { toast.error(errorMessage(error)); } }
  return <div className="s3-business-grid"><section className="s2-panel"><h2>Nueva tienda</h2><p>Crea una tienda para este evento. Puedes administrar varias.</p><form className="s3-form" onSubmit={(event) => void add(event)}><label className="s2-field"><span>Nombre</span><input required minLength={2} maxLength={255} value={name} onChange={(event) => setName(event.target.value)} /></label><button className="button" disabled={create.isPending}>Crear tienda</button></form></section><section className="s2-panel"><h2>Tiendas del evento</h2>{business.businesses.stores.length ? <div className="s2-table">{business.businesses.stores.map(store => <div key={store.id}><span><strong>{store.name}</strong><small>{store.event_stores[0]?.is_active ? 'Activa' : 'Inactiva'}</small><input aria-label={`Nombre de ${store.name}`} value={edits[store.id] ?? store.name} onChange={(event) => setEdits({ ...edits, [store.id]: event.target.value })} /></span><span className="s2-row-actions"><button className="s2-outline" disabled={update.isPending || (edits[store.id] ?? store.name).trim() === store.name} onClick={() => void change(store.id, { name: edits[store.id] })}>Guardar nombre</button><button className="s2-outline" disabled={update.isPending} onClick={() => void change(store.id, { isActive: !store.event_stores[0]?.is_active })}>{store.event_stores[0]?.is_active ? 'Desactivar' : 'Activar'}</button></span></div>)}</div> : <State type="empty">Crea la primera tienda de tu negocio.</State>}</section></div>;
}

function ProductsPanel({ eventId, business }: { eventId: string; business: Business }) {
  const businessId = business.business_id;
  const products = useProducts(eventId, businessId);
  const save = useSaveProduct(eventId, businessId);
  const storeProduct = useStoreProduct(eventId, businessId);
  const [form, setForm] = useState({ id: '', name: '', description: '', pricePoints: '', isActive: true, initialStock: '' });
  function edit(product: Product) { setForm({ id: product.id, name: product.name, description: product.description || '', pricePoints: product.base_price, isActive: product.is_active, initialStock: '' }); }
  async function submit(event: FormEvent) {
    event.preventDefault();
    try { await save.mutateAsync({ ...form, initialStock: !form.id && form.initialStock !== '' ? Number(form.initialStock) : undefined }); toast.success(form.id ? 'Producto actualizado.' : 'Producto creado.'); setForm({ id: '', name: '', description: '', pricePoints: '', isActive: true, initialStock: '' }); }
    catch (error) { toast.error(errorMessage(error)); }
  }
  async function toggle(product: Product) {
    try { await save.mutateAsync({ id: product.id, isActive: !product.is_active }); toast.success(product.is_active ? 'Producto desactivado.' : 'Producto activado.'); }
    catch (error) { toast.error(errorMessage(error)); }
  }
  async function availability(product: Product, storeId: string, isAvailable: boolean) { try { await storeProduct.mutateAsync({ productId: product.id, storeId, isAvailable }); toast.success('Disponibilidad actualizada.'); } catch (error) { toast.error(errorMessage(error)); } }
  return <div className="s3-business-grid"><section className="s2-panel"><h2>{form.id ? 'Editar producto' : 'Nuevo producto'}</h2><form className="s3-form" onSubmit={(event) => void submit(event)}><label className="s2-field"><span>Nombre</span><input required minLength={2} maxLength={255} value={form.name} onChange={(event) => setForm({ ...form, name: event.target.value })} /></label><label className="s2-field"><span>Descripción</span><textarea maxLength={2000} value={form.description} onChange={(event) => setForm({ ...form, description: event.target.value })} /></label><label className="s2-field"><span>Precio en puntos</span><input required inputMode="decimal" value={form.pricePoints} onChange={(event) => setForm({ ...form, pricePoints: event.target.value })} placeholder="35.00" /></label>{!form.id && <label className="s2-field"><span>Stock inicial por tienda (opcional)</span><input inputMode="numeric" value={form.initialStock} onChange={(event) => setForm({ ...form, initialStock: event.target.value.replace(/\D/g, '') })} placeholder="Ej. 100" /><small className="field-hint">Activa el control de stock en cada tienda del evento.</small></label>}<label className="s2-check"><input type="checkbox" checked={form.isActive} onChange={(event) => setForm({ ...form, isActive: event.target.checked })} /> Disponible</label><div className="s2-row-actions"><button type="submit" className="button" disabled={save.isPending || !form.name.trim() || Number(form.pricePoints) <= 0}>{save.isPending ? 'Guardando…' : form.id ? 'Guardar cambios' : 'Crear producto'}</button>{form.id && <button type="button" className="s2-outline" onClick={() => setForm({ id: '', name: '', description: '', pricePoints: '', isActive: true, initialStock: '' })}>Cancelar</button>}</div></form></section>
    <section className="s2-panel"><h2>Productos</h2>{products.isLoading ? <State /> : products.isError ? <State type="error">No se pudieron cargar los productos.</State> : !products.data?.length ? <State type="empty">Aún no hay productos.</State> : <div className="s2-table">{products.data.map((product) => <div key={product.id}><span><strong>{product.name}</strong><small>{product.description || 'Sin descripción'} · {points(product.base_price)} pts · {product.is_active ? 'Activo' : 'Inactivo'}</small><div className="store-availability">{business.businesses.stores.map(store => <label key={store.id}><input type="checkbox" disabled={storeProduct.isPending} checked={product.store_products.find(link => link.store_id === store.id)?.is_available ?? false} onChange={(event) => void availability(product, store.id, event.target.checked)} />{store.name}</label>)}</div></span><span className="s2-row-actions"><button className="s2-outline" type="button" onClick={() => edit(product)}>Editar</button><button className="s2-outline" type="button" disabled={save.isPending} onClick={() => void toggle(product)}>{product.is_active ? 'Desactivar' : 'Activar'}</button></span></div>)}</div>}</section></div>;
}

function HelpersPanel({ eventId, business }: { eventId: string; business: Business }) {
  const businessId = business.business_id;
  const stores = business.businesses.stores.filter(store => store.event_stores[0]?.is_active);
  const helpers = useHelpers(eventId, businessId);
  const assign = useAssignHelper(eventId, businessId);
  const move = useMoveHelper(eventId, businessId);
  const deactivate = useDeactivateHelper(eventId, businessId);
  const [search, setSearch] = useState('');
  const candidates = useHelperCandidates(eventId, businessId, search);
  const [userId, setUserId] = useState('');
  const [storeId, setStoreId] = useState('');
  const [moveStore, setMoveStore] = useState<Record<string, string>>({});
  async function add() {
    try { await assign.mutateAsync({ userId, storeId }); toast.success('Ayudante asignado a la tienda.'); setUserId(''); setSearch(''); setStoreId(''); }
    catch (error) { toast.error(errorMessage(error)); }
  }
  async function transfer(assignmentId: string) {
    try { await move.mutateAsync({ assignmentId, storeId: moveStore[assignmentId] }); toast.success('Ayudante movido. El historial anterior se conservó.'); }
    catch (error) { toast.error(errorMessage(error)); }
  }
  async function end(assignmentId: string) {
    try { await deactivate.mutateAsync(assignmentId); toast.success('Ayudante desactivado.'); }
    catch (error) { toast.error(errorMessage(error)); }
  }
  return <div className="s3-business-grid"><section className="s2-panel"><h2>Asignar ayudante</h2><p>Busca una cuenta activa y elige una tienda de este evento.</p><label className="s2-field"><span>Buscar por nombre o correo</span><input value={search} onChange={(event) => { setSearch(event.target.value); setUserId(''); }} placeholder="Escribe al menos 2 caracteres" /></label>{candidates.isLoading && <State />}{candidates.isError && <State type="error">No se pudo buscar ayudantes.</State>}{!!candidates.data?.length && <div className="s3-candidates">{candidates.data.map((candidate) => <button type="button" key={candidate.id} className={userId === candidate.id ? 'selected' : ''} onClick={() => setUserId(candidate.id)}><strong>{candidate.first_name} {candidate.last_name}</strong><small>{candidate.email}</small></button>)}</div>}
      <label className="s2-field"><span>Tienda</span><select value={storeId} onChange={(event) => setStoreId(event.target.value)}><option value="">Selecciona una tienda</option>{stores.map((store) => <option value={store.id} key={store.id}>{store.name}</option>)}</select></label><button type="button" className="button" disabled={!userId || !storeId || assign.isPending} onClick={() => void add()}>{assign.isPending ? 'Asignando…' : 'Asignar a tienda'}</button>{!stores.length && <p className="s2-note">Este negocio no tiene tiendas activas en el evento. Créalas en la pestaña Tiendas.</p>}<p className="s2-note">¿La persona aún no tiene cuenta de ayudante? Invítala por correo más abajo.</p></section>
    <section className="s2-panel"><h2>Personal / Ayudantes</h2>{helpers.isLoading ? <State /> : helpers.isError ? <State type="error">No se pudieron cargar ayudantes.</State> : !helpers.data?.length ? <State type="empty">Aún no hay asignaciones.</State> : <div className="s3-helper-list">{helpers.data.map((helper) => <article key={helper.id}><div><strong>{helper.users.first_name} {helper.users.last_name}</strong><small>{helper.stores.name} · {helper.status} · desde {dateTime(helper.start_date)}</small>{helper.end_date && <small>Finalizó {dateTime(helper.end_date)}</small>}</div>{helper.status === 'ACTIVA' && <div className="s2-row-actions"><select aria-label={`Nueva tienda de ${helper.users.first_name}`} value={moveStore[helper.id] || ''} onChange={(event) => setMoveStore({ ...moveStore, [helper.id]: event.target.value })}><option value="">Mover a…</option>{stores.filter((store) => store.id !== helper.store_id).map((store) => <option key={store.id} value={store.id}>{store.name}</option>)}</select><button type="button" className="s2-outline" disabled={!moveStore[helper.id] || move.isPending} onClick={() => void transfer(helper.id)}>Mover</button><button type="button" className="s2-outline" disabled={deactivate.isPending} onClick={() => void end(helper.id)}>Desactivar</button></div>}</article>)}</div>}</section></div>;
}

type Section = 'overview' | 'stores' | 'products' | 'helpers' | 'sales' | 'settlements';

function BusinessOverview({ eventId, business }: { eventId: string; business: Business }) {
  const overview = useBusinessOverview(eventId, business.business_id);
  if (overview.isLoading) return <State />;
  if (overview.isError || !overview.data) return <State type="error">No se pudo cargar el resumen del negocio.</State>;
  const data = overview.data;
  return <div className="ds-stack">
    <div className="ds-grid ds-grid-4">
      <Stat icon={ReceiptText} label="Ventas del evento" value={pts(data.sales.points)} foot={`${data.sales.count} ventas · ${bob(data.sales.points)}`} tone="success" href="/business/sales" />
      <Stat icon={CalendarDays} label="Ventas de hoy" value={pts(data.today.points)} foot={`${data.today.count} ventas`} tone="accent" />
      <Stat icon={Store} label="Tiendas activas" value={data.stores} foot={`${data.products} productos activos`} href="/business/stores" />
      <Stat icon={Users} label="Ayudantes activos" value={data.helpers} href="/business/helpers" />
    </div>
    <div className="ds-split">
      <section className="s2-panel"><div className="ds-card-head"><h2 style={{ margin: 0 }}>Alertas de stock</h2><Link className="s2-text" to="/business/products">Gestionar inventario →</Link></div>
        {!data.alerts.length ? <Callout tone="success" title="Inventario sin alertas">Ningún producto con control de stock está bajo su umbral.</Callout> : <div className="s2-table">{data.alerts.map(alert => <div key={`${alert.store}:${alert.product}`}><span><b>{alert.product}</b><small>{alert.store} · quedan {alert.stock}</small></span><Pill tone={STATUS_TONE[alert.status]}>{STATUS_LABEL[alert.status]}</Pill></div>)}</div>}
      </section>
      <section className="s2-panel"><div className="ds-card-head"><h2 style={{ margin: 0 }}>Liquidación</h2><Link className="s2-text" to="/business/settlements">Ver detalle →</Link></div>
        {data.settlement ? <div className="ds-stack"><div className="ds-between"><span className="ds-mono">{data.settlement.code}</span><Pill tone={STATUS_TONE[data.settlement.status]}>{STATUS_LABEL[data.settlement.status]}</Pill></div><strong className="ds-big-number">{bob(data.settlement.net_payable)}</strong></div> : <EmptyState icon={Landmark} title="Sin liquidaciones" description="Al terminar el evento solicita aquí el pago de tus ventas." />}
      </section>
    </div>
  </div>;
}

export default function BusinessPage({ section = 'overview' }: { section?: Section }) {
  const { data: session } = useCurrentUser();
  const eventId = session?.currentAssignment?.role === 'BUSINESS_USER' ? session.currentAssignment.events.id : '';
  const businesses = useBusinesses(eventId);
  const [selectedId, setSelectedId] = useState('');
  const business = businesses.data?.find((item) => item.business_id === selectedId) || businesses.data?.[0];
  const tabs: [Section, string, string][] = [['overview', '/business', 'Resumen'], ['products', '/business/products', 'Productos y stock'], ['stores', '/business/stores', 'Tiendas'], ['helpers', '/business/helpers', 'Ayudantes'], ['sales', '/business/sales', 'Ventas y métricas'], ['settlements', '/business/settlements', 'Liquidaciones']];
  return <AppShell><div className="s2-page ds-stack">
    <PageHeader eyebrow={`NEGOCIO / ${(session?.currentAssignment?.events.name || 'EVENTO').toUpperCase()}`} title={business?.businesses.name || 'Mi negocio'} description="Tiendas, productos, stock, ayudantes, ventas y liquidación de tu negocio en este evento." />
    {!eventId ? <State type="error">Selecciona una asignación activa de negocio.</State> : businesses.isLoading ? <State /> : businesses.isError ? <State type="error">No se pudieron cargar tus negocios.</State> : !business ? <EmptyState icon={Store} title="No tienes un negocio vinculado a este evento" description="Administración debe asociar tu negocio al evento." /> : <>
      {businesses.data && businesses.data.length > 1 && <label className="s2-field s3-business-select"><span>Negocio</span><select value={business.business_id} onChange={(event) => setSelectedId(event.target.value)}>{businesses.data.map((item) => <option key={item.business_id} value={item.business_id}>{item.businesses.name}</option>)}</select></label>}
      <nav className="s2-tabs" aria-label="Secciones del negocio">{tabs.map(([key, to, label]) => <Link key={key} className={section === key ? 'active' : ''} aria-current={section === key ? 'page' : undefined} to={to}>{label}</Link>)}</nav>
      {section === 'overview' ? <BusinessOverview eventId={eventId} business={business} />
        : section === 'stores' ? <StoresPanel eventId={eventId} business={business} />
        : section === 'products' ? <div className="ds-stack"><InventoryPanel eventId={eventId} business={business} /><ProductsPanel eventId={eventId} business={business} /></div>
        : section === 'helpers' ? <div className="ds-stack"><HelpersPanel eventId={eventId} business={business} /><HelperInvitations eventId={eventId} business={business} /></div>
        : section === 'settlements' ? <SettlementsPanel eventId={eventId} business={business} />
        : <BusinessSales eventId={eventId} business={business} />}
    </>}
  </div></AppShell>;
}
