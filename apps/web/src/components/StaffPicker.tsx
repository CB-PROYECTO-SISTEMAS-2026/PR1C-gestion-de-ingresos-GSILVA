import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { toast } from 'sonner';
import { api, ApiError } from '../api/client';
import { State } from './ui';
import { roleLabel } from '../api/ops';

type Candidate = { id: string; first_name: string; last_name: string; email: string; document_number?: string | null; photo_url?: string | null; role: string; scope?: string | null; assigned: boolean };
const roles = [ ['','Todos los roles'], ['RECARGADOR','Recargador'], ['SUPERVISOR_ACCESOS','Supervisor accesos'], ['SUPERVISOR_MANILLAS','Supervisor manillas'], ['REFUND_OPERATOR','Devoluciones'] ];
export default function StaffPicker({ eventId, onUpdated }: { eventId: string; onUpdated: () => void }) {
  const [query, setQuery] = useState('');
  const [role, setRole] = useState('');
  const [availability, setAvailability] = useState('');
  const [busy, setBusy] = useState('');
  const params = new URLSearchParams();
  if (query.trim().length >= 2) params.set('q', query.trim());
  if (role) params.set('role', role);
  if (availability) params.set('availability', availability);
  const candidates = useQuery({ queryKey: ['staff-candidates', eventId, query, role, availability], queryFn: () => api<Candidate[]>(`/management/events/${eventId}/staff-candidates?${params}`), enabled: !!eventId && (query.trim().length === 0 || query.trim().length >= 2) });
  async function assign(candidate: Candidate) {
    setBusy(`${candidate.id}:${candidate.role}:${candidate.scope}`);
    try { await api(`/management/events/${eventId}/staff`, { method: 'POST', body: JSON.stringify({ userId: candidate.id, role: candidate.role, scope: candidate.scope || undefined }) }); toast.success('Personal asignado.'); await candidates.refetch(); onUpdated(); }
    catch (error) { toast.error(error instanceof ApiError ? error.message : 'No se pudo asignar la cuenta.'); }
    finally { setBusy(''); }
  }
  return <section className="staff-picker"><h3>Buscar personal QPass</h3><p>Se utiliza el rol operativo que ya tiene cada cuenta. Los ayudantes se gestionan desde su negocio.</p><div className="staff-filters"><label className="s2-field"><span>Nombre, correo o documento</span><input value={query} onChange={(event) => setQuery(event.target.value)} placeholder="Buscar personal por nombre, correo o documento..." /></label><label className="s2-field"><span>Rol</span><select value={role} onChange={(event) => setRole(event.target.value)}>{roles.map(([value,label]) => <option value={value} key={value}>{label}</option>)}</select></label><label className="s2-field"><span>Asignación</span><select value={availability} onChange={(event) => setAvailability(event.target.value)}><option value="">Todas</option><option value="available">Disponibles</option><option value="assigned">Asignadas</option></select></label></div>{query.trim().length === 1 ? <p>Escribe al menos dos caracteres.</p> : candidates.isLoading ? <State /> : candidates.isError ? <State type="error">No se pudo buscar personal.</State> : !candidates.data?.length ? <State type="empty">No hay cuentas con ese rol activo.</State> : <div className="staff-results">{candidates.data.map(candidate => <article key={`${candidate.id}:${candidate.role}:${candidate.scope}`}><div className="staff-avatar">{candidate.photo_url ? <img src={candidate.photo_url} alt="" /> : candidate.first_name[0]}</div><div><strong>{candidate.first_name} {candidate.last_name}</strong><small>{candidate.email}{candidate.document_number ? ` · ${candidate.document_number}` : ''}</small><small>{roleLabel(candidate.role, candidate.scope)} · {candidate.assigned ? 'ya asignada a este evento' : 'disponible'}</small></div><button className="btn btn-secondary btn-sm" disabled={candidate.assigned || !!busy} onClick={() => void assign(candidate)}>{candidate.assigned ? 'Asignada' : 'Asignar'}</button></article>)}</div>}</section>;
}
