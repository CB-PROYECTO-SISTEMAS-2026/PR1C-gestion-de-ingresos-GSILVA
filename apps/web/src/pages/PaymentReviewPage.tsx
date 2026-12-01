import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Check, ExternalLink, X } from 'lucide-react';
import { useState } from 'react';
import { api } from '../api/client';
import AppShell from '../components/AppShell';
import { State } from '../components/ui';
import { toast } from 'sonner';

type PaymentOrder = {
  id: string; eventId: string; eventName: string; totalAmount: string; createdAt: string;
  buyer: { id: string; first_name: string; last_name: string; email: string };
  tickets: Array<{ beneficiary_name: string | null; beneficiary_email: string; ticket_types: { name: string } }>;
  receipt: { id: string; createdAt: string; fileName: string | null; url: string } | null;
};

export default function PaymentReviewPage() {
  const queryClient = useQueryClient();
  const [reasons, setReasons] = useState<Record<string, string>>({});
  const orders = useQuery({ queryKey: ['payment-review'], queryFn: () => api<PaymentOrder[]>('/management/payment-orders') });
  const review = useMutation({
    mutationFn: ({ id, approved }: { id: string; approved: boolean }) => api(`/management/payment-orders/${id}/review`, { method: 'POST', body: JSON.stringify({ approved, rejectionReason: reasons[id] }) }),
    onSuccess: (_result, variables) => { toast.success(variables.approved ? 'Pago aprobado.' : 'Pago rechazado.'); queryClient.invalidateQueries({ queryKey: ['payment-review'] }); },
    onError: () => toast.error('No se pudo guardar la decisión de pago.'),
  });
  return <AppShell><main className="payment-review-page"><header><span>ADMINISTRACIÓN</span><h1>Revisión de pagos</h1><p>Comprueba el comprobante y aprueba o rechaza cada orden.</p></header>
    {orders.isLoading ? <State/> : orders.isError ? <State type="error">No se pudieron cargar los pagos pendientes.</State> : !orders.data?.length ? <State type="empty">No hay comprobantes pendientes de revisión.</State> : <div className="payment-review-list">{orders.data.map((order) => <article key={order.id} className="payment-review-card"><div className="payment-review-info"><span>ORDEN #{order.id} · {order.eventName}</span><h2>{order.buyer.first_name} {order.buyer.last_name}</h2><p>{order.buyer.email}</p><strong>{Number(order.totalAmount).toFixed(2)} Bs</strong><ul>{order.tickets.map((ticket,index)=><li key={`${order.id}-${index}`}>{ticket.ticket_types.name} · {ticket.beneficiary_name||ticket.beneficiary_email}</li>)}</ul></div><div className="payment-review-proof">{order.receipt?<><a href={order.receipt.url} target="_blank" rel="noreferrer"><img src={order.receipt.url} alt={`Comprobante de la orden ${order.id}`}/><span><ExternalLink size={14}/> Abrir comprobante</span></a><small>{order.receipt.fileName||'Comprobante enviado'}</small></>:<State type="error">La orden no tiene un archivo de comprobante.</State>}</div><div className="payment-review-actions"><label>Motivo de rechazo (obligatorio si rechazas)<textarea value={reasons[order.id]||''} maxLength={500} onChange={(e)=>setReasons((current)=>({...current,[order.id]:e.target.value}))}/></label><div><button type="button" className="button" disabled={!order.receipt||review.isPending} onClick={()=>review.mutate({id:order.id,approved:true})}><Check size={16}/> Aprobar</button><button type="button" className="button secondary" disabled={!order.receipt||!reasons[order.id]?.trim()||review.isPending} onClick={()=>review.mutate({id:order.id,approved:false})}><X size={16}/> Rechazar</button></div></div></article>)}</div>}
  </main></AppShell>;
}
