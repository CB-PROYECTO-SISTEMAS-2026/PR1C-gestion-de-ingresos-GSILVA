import { FormEvent, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Store, UserRoundPlus } from 'lucide-react';
import { toast } from 'sonner';
import { api } from '../api/client';
import { Button, State } from './ui';

type StoreItem = { id: string; name: string; assigned: boolean };
type Business = { stores: StoreItem[] };
type Helper = { id: string; status: string; users: { first_name: string; last_name: string; email: string }; stores: { id: string; name: string } };
export default function HelperStoreAssigner({ eventId }: { eventId: string }) {
  const client = useQueryClient();
  const [email, setEmail] = useState('');
  const [storeId, setStoreId] = useState('');
  const stores = useQuery({ queryKey: ['event-business-stores', eventId], queryFn: () => api<Business[]>(`/management/events/${eventId}/businesses`) });
  const helpers = useQuery({ queryKey: ['event-helpers', eventId], queryFn: () => api<Helper[]>(`/management/events/${eventId}/helpers`) });
  const available = stores.data?.flatMap(business => business.stores).filter(store => store.assigned) || [];
  const assign = useMutation({ mutationFn: () => api(`/management/events/${eventId}/helpers`, { method: 'POST', body: JSON.stringify({ email, storeId: storeId || available[0]?.id }) }), onSuccess: () => { toast.success('Ayudante asignado a la tienda.'); setEmail(''); client.invalidateQueries({ queryKey: ['event-helpers', eventId] }); }, onError: (error: Error) => toast.error(error.message || 'No se pudo asignar al ayudante.') });
  function submit(event: FormEvent) { event.preventDefault(); assign.mutate(); }
  return <section className="event-staff-assignment"><header><div><span>TIENDAS DEL EVENTO</span><h2>Asignar ayudantes</h2><p>Vincula un usuario activo con una tienda que ya participa en este evento.</p></div><Store/></header>
    {stores.isLoading ? <State/> : stores.isError ? <State type="error">No se pudieron cargar las tiendas del evento.</State> : !available.length ? <State type="empty">Primero asigna una tienda al evento desde Negocios participantes.</State> : <form className="staff-assignment-form" onSubmit={submit}>
      <label className="field"><span>Tienda</span><select required value={storeId || available[0].id} onChange={event => setStoreId(event.target.value)}>{available.map(store => <option key={store.id} value={store.id}>{store.name}</option>)}</select></label>
      <label className="field"><span>Correo del ayudante</span><input type="email" required value={email} onChange={event => setEmail(event.target.value)} placeholder="persona@correo.com" /></label>
      <Button type="submit" busy={assign.isPending}><UserRoundPlus size={17}/> Asignar ayudante</Button>
    </form>}
    {helpers.isLoading ? <State/> : helpers.isError ? <State type="error">No se pudieron consultar los ayudantes.</State> : helpers.data?.length ? <div className="event-staff-list">{helpers.data.map(helper => <article key={helper.id}><div><strong>{helper.users.first_name} {helper.users.last_name}</strong><span>{helper.users.email}</span></div><b>{helper.stores.name}</b><small>{helper.status}</small></article>)}</div> : <State type="empty">No hay ayudantes asignados.</State>}
  </section>;
}
