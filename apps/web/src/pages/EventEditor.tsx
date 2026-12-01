import { FormEvent, useEffect, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { useMutation, useQuery } from '@tanstack/react-query';
import { ArrowLeft, CalendarDays, Save } from 'lucide-react';
import { toast } from 'sonner';
import { api, ApiError } from '../api/client';
import AppShell from '../components/AppShell';
import TicketTypeEditor from '../components/TicketTypeEditor';
import OrganizerAssigner from '../components/OrganizerAssigner';
import EventStaffAssigner from '../components/EventStaffAssigner';
import BusinessAssigner from '../components/BusinessAssigner';
import HelperStoreAssigner from '../components/HelperStoreAssigner';
import { Button, Field, State } from '../components/ui';

type EventRecord = { id: string; name: string; description: string | null; start_at: string; end_at: string; location: string | null; max_capacity: number; access_mode: 'VIRTUAL_QR' | 'PHYSICAL_WRISTBAND' };
type Capacity = { total: number; confirmed: number; reserved: number; available: number };
type EventForm = { name: string; description: string; organizationName: string; startAt: string; endAt: string; location: string; maxCapacity: string; accessMode: EventRecord['access_mode'] };
const initial: EventForm = { name: '', description: '', organizationName: '', startAt: '', endAt: '', location: '', maxCapacity: '100', accessMode: 'VIRTUAL_QR' };
const localDate = (value?: string | null) => value ? new Date(value).toISOString().slice(0, 16) : '';

export default function EventEditor() {
  const { eventId } = useParams();
  const existing = useQuery({ queryKey: ['management-event', eventId], queryFn: () => api<EventRecord>(`/management/events/${eventId}`), enabled: Boolean(eventId) });
  const capacity = useQuery({ queryKey: ['management-event-capacity', eventId], queryFn: () => api<Capacity>(`/management/events/${eventId}/capacity`), enabled: Boolean(eventId) });
  const [form, setForm] = useState<EventForm>(initial);
  useEffect(() => {
    if (!existing.data) return;
    const event = existing.data;
    setForm((current) => ({ ...current, name: event.name, description: event.description ?? '', startAt: localDate(event.start_at), endAt: localDate(event.end_at), location: event.location ?? '', maxCapacity: String(event.max_capacity), accessMode: event.access_mode }));
  }, [existing.data]);
  const save = useMutation({
    mutationFn: () => api<EventRecord>(eventId ? `/management/events/${eventId}` : '/management/events', {
      method: eventId ? 'PATCH' : 'POST',
      body: JSON.stringify({ ...form, maxCapacity: Number(form.maxCapacity), ...(eventId ? {} : { organizationName: form.organizationName }) }),
    }),
    onSuccess: (event) => toast.success(eventId ? 'Evento actualizado.' : `Evento creado: ${event.name}`),
    onError: (error) => toast.error(error instanceof ApiError ? error.message : 'No se pudo guardar el evento.'),
  });
  const change = (key: keyof EventForm, value: string) => setForm((current) => ({ ...current, [key]: value }));
  if (eventId && existing.isLoading) return <AppShell><State /></AppShell>;
  if (eventId && (existing.isError || !existing.data)) return <AppShell><State type="error">No se pudo cargar el evento.</State></AppShell>;
  async function submit(event: FormEvent) { event.preventDefault(); await save.mutateAsync(); }

  return <AppShell><main className="dashboard">
    <header className="dash-head"><div><span>GESTIÓN DE EVENTOS</span><h1>{eventId ? 'Editar evento' : 'Crear evento'}</h1><p>Configura los datos principales y valida las fechas antes de guardar.</p></div><CalendarDays /></header>
    <form className="auth-form" onSubmit={submit}>
      <div className="form-grid">
        <Field label="Nombre del evento" required maxLength={255} value={form.name} onChange={(e) => change('name', e.target.value)} />
        {!eventId && <Field label="Organización responsable" required maxLength={255} value={form.organizationName} onChange={(e) => change('organizationName', e.target.value)} />}
        <Field label="Fecha y hora de inicio" type="datetime-local" required value={form.startAt} onChange={(e) => change('startAt', e.target.value)} />
        <Field label="Fecha y hora de finalización" type="datetime-local" required value={form.endAt} onChange={(e) => change('endAt', e.target.value)} />
        <Field label="Lugar" required maxLength={255} value={form.location} onChange={(e) => change('location', e.target.value)} />
        <Field label="Aforo máximo" type="number" min={1} required value={form.maxCapacity} onChange={(e) => change('maxCapacity', e.target.value)} />
        <label className="field"><span>Modalidad de acceso</span><select value={form.accessMode} onChange={(e) => change('accessMode', e.target.value)}><option value="VIRTUAL_QR">QR virtual</option><option value="PHYSICAL_WRISTBAND">Manilla física</option></select></label>
      </div>
      {eventId && capacity.data && <section className="capacity-summary" aria-label="Aforo actual"><div><span>Aforo máximo</span><strong>{capacity.data.total}</strong></div><div><span>Entradas confirmadas</span><strong>{capacity.data.confirmed}</strong></div><div><span>Reservas vigentes</span><strong>{capacity.data.reserved}</strong></div><div><span>Disponibles</span><strong>{capacity.data.available}</strong></div></section>}
      <label className="field"><span>Descripción</span><textarea rows={5} maxLength={20000} value={form.description} onChange={(e) => change('description', e.target.value)} /></label>
      <div className="form-actions"><Link to="/admin"><ArrowLeft size={18}/> Volver</Link><Button type="submit" busy={save.isPending}><Save size={18}/>{eventId ? 'Guardar cambios' : 'Crear evento'}</Button></div>
    </form>
    {eventId && <TicketTypeEditor eventId={eventId}/>}
    {eventId && <OrganizerAssigner eventId={eventId}/>}
    {eventId && <EventStaffAssigner eventId={eventId}/>}
    {eventId && <BusinessAssigner eventId={eventId}/>}
    {eventId && <HelperStoreAssigner eventId={eventId}/>}
  </main></AppShell>;
}
