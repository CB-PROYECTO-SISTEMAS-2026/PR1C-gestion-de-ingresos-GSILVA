import { FormEvent, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { UserRound, UserRoundPlus } from 'lucide-react';
import { toast } from 'sonner';
import { api, ApiError } from '../api/client';
import { Button, Field, State } from './ui';

type OrganizerAssignment = { id: string; users: { id: string; first_name: string; last_name: string; email: string; global_role: string } };

export default function OrganizerAssigner({ eventId }: { eventId: string }) {
  const queryClient = useQueryClient();
  const queryKey = ['management-event-organizers', eventId];
  const organizers = useQuery({ queryKey, queryFn: () => api<OrganizerAssignment[]>(`/management/events/${eventId}/organizers`) });
  const [email, setEmail] = useState('');
  const assign = useMutation({
    mutationFn: () => api<OrganizerAssignment>(`/management/events/${eventId}/organizers`, { method: 'POST', body: JSON.stringify({ email }) }),
    onSuccess: async () => { await queryClient.invalidateQueries({ queryKey }); toast.success('Organizador asignado al evento.'); setEmail(''); },
    onError: (error) => toast.error(error instanceof ApiError ? error.message : 'No se pudo asignar el organizador.'),
  });
  async function submit(event: FormEvent) { event.preventDefault(); await assign.mutateAsync(); }
  return <section className="organizer-assignment">
    <header><div><span>ORGANIZACIÓN DEL EVENTO</span><h2>Asignar organizador</h2><p>La asignación aplica a este evento y conserva el rol global del usuario.</p></div><UserRound/></header>
    <form className="organizer-form" onSubmit={submit}><Field label="Correo de una cuenta activa" type="email" required maxLength={255} value={email} onChange={(e) => setEmail(e.target.value)} placeholder="organizador@uma.bo"/><Button type="submit" busy={assign.isPending}><UserRoundPlus size={17}/> Asignar a este evento</Button></form>
    {organizers.isLoading ? <State/> : organizers.isError ? <State type="error">No se pudieron consultar las asignaciones.</State> : organizers.data?.length ? <div className="organizer-list">{organizers.data.map(({ id, users }) => <article key={id}><UserRound/><div><strong>{users.first_name} {users.last_name}</strong><span>{users.email}</span></div><small>{users.global_role}</small></article>)}</div> : <State type="empty">Aún no se asignaron organizadores.</State>}
  </section>;
}
