import { FormEvent, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Pencil, Plus, Ticket, X } from 'lucide-react';
import { toast } from 'sonner';
import { api, ApiError } from '../api/client';
import { Button, Field, State } from './ui';

type TicketType = { id: string; name: string; description: string | null; price: string; quota: number; is_active: boolean };
type TypeForm = { name: string; description: string; price: string; quota: string };
const empty: TypeForm = { name: '', description: '', price: '', quota: '' };

export default function TicketTypeEditor({ eventId }: { eventId: string }) {
  const queryClient = useQueryClient();
  const queryKey = ['management-ticket-types', eventId];
  const types = useQuery({ queryKey, queryFn: () => api<TicketType[]>(`/management/events/${eventId}/ticket-types`) });
  const [form, setForm] = useState<TypeForm>(empty);
  const [editingId, setEditingId] = useState<string | null>(null);
  const save = useMutation({
    mutationFn: () => api<TicketType>(`/management/events/${eventId}/ticket-types${editingId ? `/${editingId}` : ''}`, {
      method: editingId ? 'PATCH' : 'POST', body: JSON.stringify({ ...form, price: Number(form.price), quota: Number(form.quota) }),
    }),
    onSuccess: async () => { await queryClient.invalidateQueries({ queryKey }); toast.success(editingId ? 'Tipo de entrada actualizado.' : 'Tipo de entrada creado.'); setEditingId(null); setForm(empty); },
    onError: (error) => toast.error(error instanceof ApiError ? error.message : 'No se pudo guardar el tipo de entrada.'),
  });
  function edit(type: TicketType) { setEditingId(type.id); setForm({ name: type.name, description: type.description || '', price: type.price, quota: String(type.quota) }); }
  async function submit(event: FormEvent) { event.preventDefault(); await save.mutateAsync(); }

  return <section className="ticket-type-editor">
    <header><div><span>TIPOS DE ENTRADA</span><h2>Precios y cupos</h2><p>Configura opciones como General y VIP dentro del aforo del evento.</p></div><Ticket/></header>
    <form className="ticket-type-form" onSubmit={submit}>
      <div className="form-grid"><Field label="Nombre del tipo" required maxLength={100} placeholder="General o VIP" value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })}/><Field label="Precio" type="number" min={0} step="0.01" required value={form.price} onChange={(e) => setForm({ ...form, price: e.target.value })}/><Field label="Cantidad disponible" type="number" min={1} step={1} required value={form.quota} onChange={(e) => setForm({ ...form, quota: e.target.value })}/></div>
      <Field label="Descripción" maxLength={5000} value={form.description} onChange={(e) => setForm({ ...form, description: e.target.value })}/>
      <div className="form-actions"><Button type="submit" busy={save.isPending}>{editingId ? <Pencil size={17}/> : <Plus size={17}/>} {editingId ? 'Guardar tipo' : 'Agregar tipo'}</Button>{editingId && <Button type="button" className="button-secondary" onClick={() => { setEditingId(null); setForm(empty); }}><X size={17}/> Cancelar edición</Button>}</div>
    </form>
    {types.isLoading ? <State/> : types.isError ? <State type="error">No se pudieron cargar los tipos de entrada.</State> : types.data?.length ? <div className="ticket-type-list">{types.data.map((type) => <article key={type.id}><div><strong>{type.name}</strong><span>{type.description || 'Sin descripción'}</span></div><div><b>{Number(type.price).toFixed(2)} Bs</b><span>{type.quota} cupos</span></div><Button type="button" className="button-secondary" onClick={() => edit(type)} aria-label={`Editar ${type.name}`}><Pencil size={16}/></Button></article>)}</div> : <State type="empty">Aún no hay tipos de entrada.</State>}
  </section>;
}
