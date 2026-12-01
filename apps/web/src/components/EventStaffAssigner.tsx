import { FormEvent, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { UserRoundCog } from 'lucide-react';
import { toast } from 'sonner';
import { api, ApiError } from '../api/client';
import { Button, Field, State } from './ui';

type Candidate = { id: string; first_name: string; last_name: string; email: string; global_role: string };
type Assignment = { id: string; role: string; scope: string | null; status: string; users: Candidate };
const roles = ['SUPERVISOR', 'RECARGADOR', 'BUSINESS_USER', 'HELPER', 'REFUND_OPERATOR'];

export default function EventStaffAssigner({ eventId }: { eventId: string }) {
  const queryClient = useQueryClient();
  const assignmentKey = ['management-event-staff', eventId];
  const [role, setRole] = useState('SUPERVISOR');
  const [scope, setScope] = useState('ACCESOS');
  const [userId, setUserId] = useState('');
  const assignments = useQuery({ queryKey: assignmentKey, queryFn: () => api<Assignment[]>(`/admin/assignments/event/${eventId}`) });
  const candidates = useQuery({ queryKey: ['staff-candidates'], queryFn: () => api<Candidate[]>('/admin/assignments/candidates') });
  const assign = useMutation({
    mutationFn: () => api('/admin/assignments', { method: 'POST', body: JSON.stringify({ eventId, userId, role, ...(role === 'SUPERVISOR' ? { scope } : {}) }) }),
    onSuccess: async () => { await queryClient.invalidateQueries({ queryKey: assignmentKey }); toast.success('Personal asignado a este evento.'); setUserId(''); },
    onError: (error) => toast.error(error instanceof ApiError ? error.message : 'No se pudo asignar el personal.'),
  });
  async function submit(event: FormEvent) { event.preventDefault(); await assign.mutateAsync(); }
  return <section className="event-staff-assignment">
    <header><div><span>PERSONAL DEL EVENTO</span><h2>Equipo operativo</h2><p>Las funciones se asignan por evento sin cambiar el rol global de la persona.</p></div><UserRoundCog/></header>
    {candidates.isError ? <State type="error">No se pudieron cargar las cuentas disponibles.</State> : <form className="staff-assignment-form" onSubmit={submit}>
      <label className="field"><span>Integrante</span><select required value={userId} onChange={(e) => setUserId(e.target.value)}><option value="">Selecciona una cuenta</option>{candidates.data?.map((user) => <option key={user.id} value={user.id}>{user.first_name} {user.last_name} · {user.email}</option>)}</select></label>
      <label className="field"><span>Función</span><select value={role} onChange={(e) => { setRole(e.target.value); setScope(''); }} >{roles.map((item) => <option key={item} value={item}>{item}</option>)}</select></label>
      {role === 'SUPERVISOR' && <label className="field"><span>Especialidad</span><select required value={scope} onChange={(e) => setScope(e.target.value)}><option value="ACCESOS">Accesos</option><option value="MANILLAS">Manillas</option><option value="AMBOS">Ambos</option></select></label>}
      <Button type="submit" busy={assign.isPending} disabled={!userId}><UserRoundCog size={17}/> Asignar personal</Button>
    </form>}
    {assignments.isLoading ? <State/> : assignments.isError ? <State type="error">No se pudieron consultar las asignaciones.</State> : assignments.data?.length ? <div className="event-staff-list">{assignments.data.map((assignment) => <article key={assignment.id}><div><strong>{assignment.users.first_name} {assignment.users.last_name}</strong><span>{assignment.users.email}</span></div><b>{assignment.role}{assignment.scope ? ` · ${assignment.scope}` : ''}</b><small>{assignment.status}</small></article>)}</div> : <State type="empty">Aún no hay personal asignado a este evento.</State>}
  </section>;
}
