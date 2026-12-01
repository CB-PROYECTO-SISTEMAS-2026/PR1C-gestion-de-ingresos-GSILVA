import { useMemo, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { useMutation, useQuery } from '@tanstack/react-query';
import { ArrowLeft, Ticket } from 'lucide-react';
import { toast } from 'sonner';
import { api, ApiError } from '../api/client';
import { PublicEvent } from '../api/types';
import AppShell from '../components/AppShell';
import { Button, State } from '../components/ui';

type TicketType = { id: string; name: string; description: string | null; price: string; quota: number; available: number };
type Availability = { eventId: string; eventAvailable: number; types: TicketType[] };
type Order = { id: string; eventId: string; eventName: string; status: string; quantity: number; totalAmount: string };

export default function CheckoutPage() {
  const { id = '' } = useParams();
  const [quantities, setQuantities] = useState<Record<string, number>>({});
  const [order, setOrder] = useState<Order | null>(null);
  const event = useQuery({ queryKey: ['public-event', id], queryFn: () => api<PublicEvent>(`/public/events/${id}`) });
  const availability = useQuery({ queryKey: ['ticket-availability', id], queryFn: () => api<Availability>(`/checkout/events/${id}/availability`) });
  const selected = useMemo(() => availability.data?.types.map((type) => ({ ticketTypeId: type.id, quantity: quantities[type.id] || 0 })).filter((line) => line.quantity > 0) ?? [], [availability.data, quantities]);
  const count = selected.reduce((sum, line) => sum + line.quantity, 0);
  const total = availability.data?.types.reduce((sum, type) => sum + Number(type.price) * (quantities[type.id] || 0), 0) ?? 0;
  const purchase = useMutation({
    mutationFn: () => api<Order>(`/checkout/events/${id}/orders`, { method: 'POST', body: JSON.stringify({ lines: selected }) }),
    onSuccess: (result) => setOrder(result),
    onError: (error) => toast.error(error instanceof ApiError ? error.message : 'No se pudo registrar la compra.'),
  });
  if (event.isLoading || availability.isLoading) return <AppShell><State/></AppShell>;
  if (event.isError || availability.isError || !event.data || !availability.data) return <AppShell><State type="error">No se pudo cargar el evento y sus entradas disponibles.</State></AppShell>;
  function setQuantity(type: TicketType, value: number) {
    setQuantities((current) => ({ ...current, [type.id]: Math.max(0, Math.min(type.available, value)) }));
  }
  if (order) return <AppShell><main className="checkout-page"><section className="checkout-confirmation"><Ticket/><span>COMPRA REGISTRADA</span><h1>{order.eventName}</h1><p>Orden #{order.id} · {order.quantity} entrada(s) · {Number(order.totalAmount).toFixed(2)} Bs</p><p>Estado: <strong>{order.status}</strong>. Continúa con las instrucciones de pago que se habilitarán en la siguiente parte del flujo.</p><Link to={`/events/${id}`}>Volver al evento</Link></section></main></AppShell>;

  return <AppShell><main className="checkout-page">
    <Link className="checkout-back" to={`/events/${id}`}><ArrowLeft size={18}/> Volver al evento</Link>
    <header><span>COMPRA DE ENTRADAS</span><h1>{event.data.name}</h1><p>{event.data.organizations.name} · {event.data.location || 'Ubicación por confirmar'}</p></header>
    <section className="checkout-selection"><div className="checkout-title"><div><span>ELIGE TUS ENTRADAS</span><h2>Tipos disponibles</h2></div><small>{availability.data.eventAvailable} lugar(es) en el evento</small></div>
      {availability.data.types.length ? availability.data.types.map((type) => <article key={type.id} className="checkout-ticket-type"><div><strong>{type.name}</strong><span>{type.description || 'Entrada general para el evento.'}</span><small>{type.available} disponible(s)</small></div><b>{Number(type.price).toFixed(2)} Bs</b><div className="quantity-control"><button type="button" aria-label={`Quitar ${type.name}`} onClick={() => setQuantity(type, (quantities[type.id] || 0) - 1)} disabled={!quantities[type.id]}>−</button><output>{quantities[type.id] || 0}</output><button type="button" aria-label={`Agregar ${type.name}`} onClick={() => setQuantity(type, (quantities[type.id] || 0) + 1)} disabled={(quantities[type.id] || 0) >= type.available || count >= 20}>+</button></div></article>) : <State type="empty">Este evento aún no tiene entradas a la venta.</State>}
      <footer><div><span>{count} entrada(s)</span><strong>Total: {total.toFixed(2)} Bs</strong></div><Button type="button" busy={purchase.isPending} disabled={!count || count > 20} onClick={() => purchase.mutate()}><Ticket size={18}/> Continuar compra</Button></footer>
    </section>
  </main></AppShell>;
}
