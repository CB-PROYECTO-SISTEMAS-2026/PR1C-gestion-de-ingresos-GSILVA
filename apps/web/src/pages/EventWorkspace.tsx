import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { ArrowLeft, CalendarDays, MapPin, Ticket, Users, Upload } from 'lucide-react';
import { useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { api } from '../api/client';
import AppShell from '../components/AppShell';
import { Badge, State } from '../components/ui';
import { toast } from 'sonner';

type ManagedEvent = { id: string; name: string; description: string | null; start_at: string; end_at: string; location: string | null; max_capacity: number; access_mode: string; status: string; bank_instructions: string | null; media_assets_events_bank_qr_asset_idTomedia_assets: { url: string } | null; organizations: { id: string; name: string } };
const date = (value: string) => new Date(value).toLocaleString('es-BO', { dateStyle: 'medium', timeStyle: 'short' });

export default function EventWorkspace() {
  const { eventId } = useParams();
  const queryClient = useQueryClient();
  const [instructions, setInstructions] = useState('');
  const event = useQuery({ queryKey: ['management-event', eventId], queryFn: () => api<ManagedEvent>(`/management/events/${eventId}`), enabled: Boolean(eventId) });
  const upload = useMutation({ mutationFn: async (file: File) => { const body = new FormData(); body.set('file', file); body.set('instructions', instructions); return api(`/management/events/${eventId}/bank-qr`, { method: 'POST', body }); }, onSuccess: () => { toast.success('QR bancario actualizado.'); queryClient.invalidateQueries({ queryKey: ['management-event', eventId] }); }, onError: () => toast.error('No se pudo guardar el QR bancario.') });
  return <AppShell><main className="dashboard">
    {event.isLoading ? <State /> : event.isError || !event.data ? <State type="error">No se pudo abrir el evento.</State> : <>
      <header className="dash-head"><div><span>ESPACIO DEL EVENTO · {event.data.organizations.name}</span><h1>{event.data.name}</h1><p>{event.data.description || 'Administración individual del evento.'}</p></div><Badge tone="muted">{event.data.status}</Badge></header>
      <section className="current-event"><small>CONTEXTO DE ADMINISTRACIÓN</small><h2>{event.data.name}</h2><p>{event.data.organizations.name} · {event.data.location || 'Lugar por confirmar'}</p></section>
      <section className="event-workspace-grid"><article><CalendarDays/><span>Fechas</span><strong>{date(event.data.start_at)}</strong><small>Hasta {date(event.data.end_at)}</small></article><article><MapPin/><span>Ubicación</span><strong>{event.data.location || 'Por confirmar'}</strong><small>Contexto de este evento</small></article><article><Users/><span>Aforo configurado</span><strong>{event.data.max_capacity}</strong><small>Capacidad del evento</small></article><article><Ticket/><span>Modalidad de acceso</span><strong>{event.data.access_mode}</strong><small>Configuración de este evento</small></article></section>
      <section className="bank-qr-editor"><div><span>QR BANCARIO EXTERNO</span><h2>Instrucciones de pago</h2><p>El pago se realiza fuera de la plataforma. No hay pasarela bancaria integrada.</p>{event.data.media_assets_events_bank_qr_asset_idTomedia_assets&&<img src={event.data.media_assets_events_bank_qr_asset_idTomedia_assets.url} alt="QR bancario del evento"/>}</div><form onSubmit={(e)=>{e.preventDefault();const file=(e.currentTarget.elements.namedItem('file') as HTMLInputElement).files?.[0];if(file)upload.mutate(file);else toast.error('Selecciona la imagen QR.');}}><label>Instrucciones<textarea value={instructions || event.data.bank_instructions || ''} maxLength={1000} onChange={(e)=>setInstructions(e.target.value)} placeholder="Banco, cuenta y referencia de pago"/></label><label className="bank-qr-file"><Upload size={18}/> Imagen del QR<input name="file" type="file" accept="image/png,image/jpeg,image/webp" required/></label><button className="button" type="submit" disabled={upload.isPending}>{upload.isPending?'Guardando…':'Guardar QR e instrucciones'}</button></form></section>
      <Link className="event-workspace-back" to="/admin/events"><ArrowLeft size={18}/> Volver al listado de eventos</Link>
    </>}
  </main></AppShell>;
}
