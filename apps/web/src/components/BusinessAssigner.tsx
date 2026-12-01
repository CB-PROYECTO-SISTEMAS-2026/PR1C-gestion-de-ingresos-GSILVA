import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Store, StoreIcon } from 'lucide-react';
import { toast } from 'sonner';
import { api, ApiError } from '../api/client';
import { Button, State } from './ui';

type Business = { id: string; name: string; assigned: boolean; stores: { id: string; name: string; assigned: boolean }[] };

export default function BusinessAssigner({ eventId }: { eventId: string }) {
  const queryClient = useQueryClient();
  const queryKey = ['management-event-businesses', eventId];
  const businesses = useQuery({ queryKey, queryFn: () => api<Business[]>(`/management/events/${eventId}/businesses`) });
  const assign = useMutation({
    mutationFn: (businessId: string) => api(`/management/events/${eventId}/businesses`, { method: 'POST', body: JSON.stringify({ businessId }) }),
    onSuccess: async () => { await queryClient.invalidateQueries({ queryKey }); toast.success('Negocio y tiendas relacionados con el evento.'); },
    onError: (error) => toast.error(error instanceof ApiError ? error.message : 'No se pudo relacionar el negocio.'),
  });
  return <section className="event-business-assignment">
    <header><div><span>NEGOCIOS PARTICIPANTES</span><h2>Negocios y tiendas</h2><p>Los negocios seleccionados y sus tiendas quedan relacionados con este evento.</p></div><Store/></header>
    {businesses.isLoading ? <State/> : businesses.isError ? <State type="error">No se pudieron cargar los negocios.</State> : businesses.data?.length ? <div className="event-business-list">{businesses.data.map((business) => <article key={business.id}>
      <div className="event-business-title"><strong>{business.name}</strong><span>{business.assigned ? 'Participa en este evento' : 'Disponible para asignar'}</span></div>
      <div className="event-business-stores">{business.stores.length ? business.stores.map((store) => <span key={store.id}><StoreIcon size={15}/>{store.name}</span>) : <small>Sin tiendas registradas.</small>}</div>
      <Button type="button" className="button-secondary" disabled={business.assigned || assign.isPending} onClick={() => assign.mutate(business.id)}>{business.assigned ? 'Asignado' : 'Relacionar negocio'}</Button>
    </article>)}</div> : <State type="empty">No hay negocios registrados para asignar.</State>}
  </section>;
}
