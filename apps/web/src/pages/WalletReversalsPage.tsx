import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { RotateCcw } from 'lucide-react';
import { toast } from 'sonner';
import { useCurrentUser } from '../api/queries';
import { api } from '../api/client';
import AppShell from '../components/AppShell';
import { Button, State } from '../components/ui';

type Recharge = { id: string; user: { first_name: string; last_name: string }; amount: string; status: string; created_at: string; reversible: boolean };
export default function WalletReversalsPage() {
  const session = useCurrentUser();
  const eventId = session.data?.currentAssignment?.events.id;
  const queryClient = useQueryClient();
  const key = ['recharger-recent', eventId];
  const query = useQuery({ queryKey: key, enabled: !!eventId, queryFn: () => api<Recharge[]>(`/recharger/events/${eventId}/recharges`) });
  const reverse = useMutation({ mutationFn: (id: string) => api(`/recharger/events/${eventId}/recharges/${id}/reverse`, { method: 'POST' }), onSuccess: () => { toast.success('Recarga revertida; el movimiento original se conservó.'); queryClient.invalidateQueries({ queryKey: key }); }, onError: (error: Error) => toast.error(error.message || 'No se pudo revertir la recarga.') });
  return <AppShell><main className="my-tickets-page"><header><span>OPERACIÓN DEL EVENTO</span><h1>Revertir recarga</h1><p>El recargador puede revertir su propia operación durante los primeros 30 segundos.</p></header>
    {!eventId ? <State type="error">Selecciona una asignación de Recargador para continuar.</State> : query.isLoading ? <State /> : query.isError ? <State type="error">No se pudieron cargar las recargas.</State> : !query.data?.length ? <State type="empty">No hay recargas recientes.</State> : <div className="my-ticket-grid">{query.data.map(item => <article className="my-ticket-card" key={item.id}><div className="my-ticket-body"><span>RECARGA #{item.id}</span><h2>Bs {item.amount}</h2><p>{item.user.first_name} {item.user.last_name}</p><small>{new Intl.DateTimeFormat('es-BO', { dateStyle: 'medium', timeStyle: 'short' }).format(new Date(item.created_at))} · {item.status}</small>
      {item.reversible && <Button type="button" busy={reverse.isPending} onClick={() => reverse.mutate(item.id)}><RotateCcw size={16}/>Revertir (30 s)</Button>}
    </div></article>)}</div>}
  </main></AppShell>;
}
