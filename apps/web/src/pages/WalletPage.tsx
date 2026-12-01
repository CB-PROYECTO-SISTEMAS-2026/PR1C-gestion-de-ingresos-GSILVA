import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Wallet, Banknote } from 'lucide-react';
import { useState } from 'react';
import { toast } from 'sonner';
import { api } from '../api/client';
import AppShell from '../components/AppShell';
import { State } from '../components/ui';
import { Button } from '../components/ui';

type WalletLots = {
  availableAmount: string;
  items: Array<{
    id: string;
    originEvent: { id: string; name: string } | null;
    originalAmount: string;
    remainingAmount: string;
    availableAmount: string;
    expiresAt: string | null;
    createdAt: string;
    status: 'VIGENTE' | 'AGOTADO' | 'VENCIDO';
  }>;
};

const money = (amount: string) => new Intl.NumberFormat('es-BO', { style: 'currency', currency: 'BOB' }).format(Number(amount));
const date = (value: string | null) => value ? new Intl.DateTimeFormat('es-BO', { dateStyle: 'medium' }).format(new Date(value)) : 'Sin vencimiento';

export default function WalletPage() {
  const [eventId, setEventId] = useState('');
  const [method, setMethod] = useState<'EFECTIVO'|'TRANSFERENCIA'>('EFECTIVO');
  const queryClient = useQueryClient();
  const lots = useQuery({ queryKey: ['wallet-lots', eventId], queryFn: () => api<WalletLots>(`/wallet/me/lots${eventId ? `?originEventId=${encodeURIComponent(eventId)}` : ''}`) });
  const withdrawals = useQuery({ queryKey: ['wallet-withdrawals'], queryFn: () => api<Array<{id:string;event_id:string|null;amount:string;method:string;status:string;created_at:string;events?:{name:string}|null}>>('/wallet/withdrawals/me') });
  const request = useMutation({ mutationFn: () => api('/wallet/withdrawals', { method: 'POST', body: JSON.stringify({ eventId, method }) }), onSuccess: () => { toast.success('Solicitud enviada para revisión manual.'); queryClient.invalidateQueries({ queryKey: ['wallet-withdrawals'] }); }, onError: (error: Error) => toast.error(error.message || 'No se pudo enviar la solicitud.') });
  const eventOptions = [...new Map((lots.data?.items || []).filter(item => item.originEvent).map(item => [item.originEvent!.id, item.originEvent!])).values()];

  return <AppShell><main className="my-tickets-page">
    <header><span>MI CUENTA</span><h1>Mi saldo</h1><p>Consulta el saldo por evento de origen y la fecha de vencimiento de cada recarga.</p></header>
    {lots.isLoading ? <State /> : lots.isError ? <State type="error">No se pudo cargar tu saldo.</State> : <>
      <section className="my-ticket-card" style={{ padding: 24, marginBottom: 24 }}>
        <span><Banknote size={15}/> RETIRO POST-EVENTO</span><h2>Solicitar devolución de saldo</h2>
        <p>Disponible después de terminar el evento y hasta 30 días después. La solicitud queda pendiente; no descuenta saldo ni confirma el pago.</p>
        <label>Evento de origen{' '}
          <select value={eventId} onChange={event => setEventId(event.target.value)}><option value="">Selecciona un evento</option>{eventOptions.map(event => <option key={event.id} value={event.id}>{event.name}</option>)}</select>
        </label>{' '}
        <label>Método{' '}<select value={method} onChange={event => setMethod(event.target.value as 'EFECTIVO'|'TRANSFERENCIA')}><option value="EFECTIVO">Efectivo</option><option value="TRANSFERENCIA">Transferencia</option></select></label>{' '}
        <Button type="button" busy={request.isPending} disabled={!eventId || Number(lots.data?.items.filter(lot => lot.originEvent?.id === eventId).reduce((sum, lot) => sum + Number(lot.availableAmount), 0) || 0) <= 0} onClick={() => request.mutate()}>Enviar solicitud</Button>
      </section>
      {!!withdrawals.data?.length && <section className="my-ticket-card" style={{ padding: 24, marginBottom: 24 }}><h2>Mis solicitudes</h2>{withdrawals.data.map(item => <p key={item.id}>{item.events?.name || 'Evento'} · Bs {item.amount} · {item.method} · {item.status}</p>)}</section>}
      <section className="my-ticket-card" style={{ padding: 24, marginBottom: 24 }}>
        <span>SALDO DISPONIBLE</span><h2>{money(lots.data?.availableAmount || '0')}</h2>
        <label>Evento de origen{' '}
          <select value={eventId} onChange={event => setEventId(event.target.value)}>
            <option value="">Todos los eventos</option>
            {eventOptions.map(event => <option key={event.id} value={event.id}>{event.name}</option>)}
          </select>
        </label>
      </section>
      {!lots.data?.items.length ? <State type="empty">No hay movimientos de saldo para mostrar.</State> : <div className="my-ticket-grid">{lots.data.items.map(lot => <article className="my-ticket-card" key={lot.id}>
        <div className="my-ticket-body"><span><Wallet size={15} /> RECARGA #{lot.id}</span><h2>{lot.originEvent?.name || 'Saldo general'}</h2>
          <p>Saldo original: {money(lot.originalAmount)}</p><p>Saldo restante: {money(lot.remainingAmount)}</p><p>Disponible: {money(lot.availableAmount)}</p>
          <p>Vence: {date(lot.expiresAt)}</p><small>Estado: {lot.status}</small>
        </div>
      </article>)}</div>}
    </>}
  </main></AppShell>;
}
