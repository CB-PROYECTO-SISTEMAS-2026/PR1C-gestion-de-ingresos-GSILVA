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
type Availability = { eventId: string; eventAvailable: number; bankQrUrl: string | null; bankInstructions: string | null; usesExternalPayment: boolean; types: TicketType[] };
type Order = { id: string; eventId: string; eventName: string; status: string; quantity: number; totalAmount: string; reservationExpiresAt?: string; invitationWarning?: string | null };
type BeneficiaryInput = { name: string; email: string };

export default function CheckoutPage() {
  const { id = '' } = useParams();
  const [quantities, setQuantities] = useState<Record<string, number>>({});
  const [beneficiaries, setBeneficiaries] = useState<Record<string, BeneficiaryInput[]>>({});
  const [order, setOrder] = useState<Order | null>(null);
  const event = useQuery({ queryKey: ['public-event', id], queryFn: () => api<PublicEvent>(`/public/events/${id}`) });
  const availability = useQuery({ queryKey: ['ticket-availability', id], queryFn: () => api<Availability>(`/checkout/events/${id}/availability`) });
  const selected = useMemo(() => availability.data?.types.map((type) => {
    const quantity = quantities[type.id] || 0;
    const people = beneficiaries[type.id] || [];
    const hasRecipients = people.some((person) => person.email.trim() || person.name.trim());
    return { ticketTypeId: type.id, quantity, ...(hasRecipients ? { beneficiaries: people.slice(0, quantity) } : {}) };
  }).filter((line) => line.quantity > 0) ?? [], [availability.data, quantities, beneficiaries]);
  const count = selected.reduce((sum, line) => sum + line.quantity, 0);
  const total = availability.data?.types.reduce((sum, type) => sum + Number(type.price) * (quantities[type.id] || 0), 0) ?? 0;
  const purchase = useMutation({
    mutationFn: () => api<Order>(`/checkout/events/${id}/orders`, { method: 'POST', body: JSON.stringify({ lines: selected }) }),
    onSuccess: (result) => setOrder(result),
    onError: (error) => toast.error(error instanceof ApiError ? error.message : 'No se pudo registrar la compra.'),
  });
  const receiptUpload = useMutation({
    mutationFn: (file: File) => { const body = new FormData(); body.set('file', file); return api<{ status: string }>(`/checkout/orders/${order?.id}/receipt`, { method: 'POST', body }); },
    onSuccess: (result) => { setOrder((current) => current ? { ...current, status: result.status } : current); toast.success('Comprobante enviado para revisión.'); },
    onError: (error) => toast.error(error instanceof ApiError ? error.message : 'No se pudo subir el comprobante.'),
  });
  if (event.isLoading || availability.isLoading) return <AppShell><State/></AppShell>;
  if (event.isError || availability.isError || !event.data || !availability.data) return <AppShell><State type="error">No se pudo cargar el evento y sus entradas disponibles.</State></AppShell>;
  function setQuantity(type: TicketType, value: number) {
    const next = Math.max(0, Math.min(type.available, value));
    setQuantities((current) => ({ ...current, [type.id]: next }));
    setBeneficiaries((current) => ({ ...current, [type.id]: (current[type.id] || []).slice(0, next) }));
  }
  const hasPartialRecipients = selected.some((line) => 'beneficiaries' in line && (line.beneficiaries?.length !== line.quantity || line.beneficiaries.some((person) => !person.email.trim())));
  function setBeneficiary(typeId: string, index: number, field: keyof BeneficiaryInput, value: string) {
    setBeneficiaries((current) => {
      const people = [...(current[typeId] || [])];
      while (people.length < (quantities[typeId] || 0)) people.push({ name: '', email: '' });
      people[index] = { ...people[index], [field]: value };
      return { ...current, [typeId]: people };
    });
  }
  if (order) return <AppShell><main className="checkout-page"><section className="checkout-confirmation"><Ticket/><span>COMPRA REGISTRADA</span><h1>{order.eventName}</h1><p>Orden #{order.id} · {order.quantity} entrada(s) · {Number(order.totalAmount).toFixed(2)} Bs</p><p>Estado: <strong>{order.status}</strong>.</p>{order.reservationExpiresAt&&<p>Los cupos se reservan hasta {new Intl.DateTimeFormat('es-BO',{dateStyle:'medium',timeStyle:'short'}).format(new Date(order.reservationExpiresAt))}.</p>}{availability.data.bankQrUrl&&<aside className="external-payment"><img src={availability.data.bankQrUrl} alt="QR bancario externo del evento"/><div><strong>Pago bancario externo</strong><p>{availability.data.bankInstructions||'Escanea el QR desde tu aplicación bancaria.'}</p><small>UMA no procesa pagos: no hay pasarela bancaria integrada.</small></div></aside>}{order.status==='ESPERANDO_PAGO'&&<form className="receipt-upload" onSubmit={(e)=>{e.preventDefault();const file=(e.currentTarget.elements.namedItem('receipt') as HTMLInputElement).files?.[0];if(file)receiptUpload.mutate(file);}}><label>Sube tu comprobante (JPG, PNG o WEBP, máximo 8 MB)<input type="file" name="receipt" accept="image/jpeg,image/png,image/webp" required/></label><Button type="submit" busy={receiptUpload.isPending}>Enviar comprobante</Button></form>}{order.invitationWarning&&<p role="alert">{order.invitationWarning}</p>}<Link to={`/events/${id}`}>Volver al evento</Link></section></main></AppShell>;

  return <AppShell><main className="checkout-page">
    <Link className="checkout-back" to={`/events/${id}`}><ArrowLeft size={18}/> Volver al evento</Link>
    <header><span>COMPRA DE ENTRADAS</span><h1>{event.data.name}</h1><p>{event.data.organizations.name} · {event.data.location || 'Ubicación por confirmar'}</p></header>
    <section className="checkout-selection"><div className="checkout-title"><div><span>ELIGE TUS ENTRADAS</span><h2>Tipos disponibles</h2></div><small>{availability.data.eventAvailable} lugar(es) en el evento</small></div>
      {availability.data.bankQrUrl&&<aside className="external-payment"><img src={availability.data.bankQrUrl} alt="QR bancario externo del evento"/><div><strong>Pago bancario externo</strong><p>{availability.data.bankInstructions||'Escanea este QR con tu aplicación bancaria.'}</p><small>El banco procesa el pago fuera de UMA. No existe una pasarela bancaria integrada.</small></div></aside>}
      {availability.data.types.length ? availability.data.types.map((type) => <article key={type.id} className="checkout-ticket-type"><div><strong>{type.name}</strong><span>{type.description || 'Entrada general para el evento.'}</span><small>{type.available} disponible(s)</small></div><b>{Number(type.price).toFixed(2)} Bs</b><div className="quantity-control"><button type="button" aria-label={`Quitar ${type.name}`} onClick={() => setQuantity(type, (quantities[type.id] || 0) - 1)} disabled={!quantities[type.id]}>−</button><output>{quantities[type.id] || 0}</output><button type="button" aria-label={`Agregar ${type.name}`} onClick={() => setQuantity(type, (quantities[type.id] || 0) + 1)} disabled={(quantities[type.id] || 0) >= type.available || count >= 20}>+</button></div>{quantities[type.id] > 0 && <div className="checkout-beneficiaries"><strong>Beneficiarios (opcional)</strong><small>Déjalos vacíos para asignar las entradas a tu cuenta.</small>{Array.from({ length: quantities[type.id] }, (_, index) => <div key={index}><label>Entrada {index + 1}<input value={beneficiaries[type.id]?.[index]?.name || ''} placeholder="Nombre del beneficiario" onChange={(event) => setBeneficiary(type.id, index, 'name', event.target.value)} /></label><label>Correo del beneficiario<input type="email" value={beneficiaries[type.id]?.[index]?.email || ''} placeholder="persona@correo.com" onChange={(event) => setBeneficiary(type.id, index, 'email', event.target.value)} /></label></div>)}</div>}</article>) : <State type="empty">Este evento aún no tiene entradas a la venta.</State>}
      <footer><div><span>{count} entrada(s)</span><strong>Total: {total.toFixed(2)} Bs</strong></div><Button type="button" busy={purchase.isPending} disabled={!count || count > 20 || hasPartialRecipients} onClick={() => purchase.mutate()}><Ticket size={18}/> Continuar compra</Button></footer>
    </section>
  </main></AppShell>;
}
