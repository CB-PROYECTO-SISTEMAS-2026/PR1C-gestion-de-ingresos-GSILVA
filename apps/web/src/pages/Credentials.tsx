import { useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { toast } from 'sonner';
import { api, ApiError } from '../api/client';
import { useCurrentUser } from '../api/queries';
import type { Session } from '../api/types';
import AppShell from '../components/AppShell';
import QrScanner from '../components/QrScanner';
import { State } from '../components/ui';

const message = (error: unknown) => error instanceof ApiError ? error.message : 'No se pudo completar la operación.';
type Batch = { id: string; quantity: number; reserve_quantity: number; size_mm: string; created_at: string };
type Candidate = {
  id: string;
  beneficiary_name: string | null;
  ticket_types: { name: string };
  users: { id: string; first_name: string; last_name: string; document_number: string | null; media_assets_users_profile_photo_asset_idTomedia_assets?: { url: string } | null };
  access_credentials: { id: string; public_code: string }[];
};

export function VirtualPass({ ticketId }: { ticketId: string }) {
  const [image, setImage] = useState('');
  const [code, setCode] = useState('');
  const [busy, setBusy] = useState(false);

  async function show() {
    setBusy(true);
    try {
      const credential = await api<{ publicCode: string; token: string }>(`/tickets/${ticketId}/credential`);
      const { default: QRCode } = await import('qrcode');
      setImage(await QRCode.toDataURL(credential.token, { width: 300, margin: 2, errorCorrectionLevel: 'M' }));
      setCode(credential.publicCode);
    } catch (error) { toast.error(message(error)); }
    finally { setBusy(false); }
  }

  return image ? <div className="virtual-pass"><img src={image} alt={`QR de acceso ${code}`} /><strong>{code}</strong><button type="button" className="s2-text" onClick={() => { setImage(''); setCode(''); }}>Ocultar QR</button></div>
    : <button type="button" className="s2-outline" disabled={busy} onClick={() => void show()}>{busy ? 'Preparando QR…' : 'Mostrar QR de acceso'}</button>;
}

export function PhysicalBatches({ eventId }: { eventId: string }) {
  const [reserveQuantity, setReserveQuantity] = useState(0);
  const [sizeMm, setSizeMm] = useState(25);
  const [customSize, setCustomSize] = useState(false);
  const [busy, setBusy] = useState(false);
  const client = useQueryClient();
  const query = useQuery({ queryKey: ['qr-batches', eventId], queryFn: () => api<Batch[]>(`/management/events/${eventId}/qr-batches`) });

  async function create() {
    setBusy(true);
    try {
      const batch = await api<Batch>(`/management/events/${eventId}/qr-batches`, {
        method: 'POST', body: JSON.stringify({ reserveQuantity, sizeMm }),
      });
      await client.invalidateQueries({ queryKey: ['qr-batches', eventId] });
      toast.success(`Lote de ${batch.quantity} QR físicos generado. Los QR de reserva no consumen aforo.`);
      await download(batch.id);
    } catch (error) { toast.error(message(error)); }
    finally { setBusy(false); }
  }

  async function download(batchId: string) {
    try {
      const response = await fetch(`${import.meta.env.VITE_API_URL || '/api'}/management/events/${eventId}/qr-batches/${batchId}/pdf`, { credentials: 'include' });
      if (!response.ok) throw new Error();
      const url = URL.createObjectURL(await response.blob());
      const link = document.createElement('a');
      link.href = url;
      link.download = `uma-lote-${batchId}.pdf`;
      link.click();
      setTimeout(() => URL.revokeObjectURL(url), 60_000);
    } catch { toast.error('No se pudo descargar el PDF. Puedes reintentarlo desde el listado.'); }
  }

  return <section className="s2-card">
    <h2>Lotes QR físicos</h2>
    <p>Genera un PDF imprimible para las entradas físicas confirmadas y una reserva adicional. La reserva no ocupa aforo del evento.</p>
    <form className="s2-toolbar" onSubmit={(event) => { event.preventDefault(); void create(); }}>
      <label className="s2-field"><span>QR adicionales de reserva</span><input type="number" min="0" max="500" value={reserveQuantity} onChange={(event) => setReserveQuantity(Number(event.target.value))} /></label>
      <label className="s2-field"><span>Tamaño del QR</span><select value={customSize ? 'custom' : String(sizeMm)} onChange={(event) => { if (event.target.value === 'custom') { setCustomSize(true); setSizeMm(40); } else { setCustomSize(false); setSizeMm(Number(event.target.value)); } }}><option value="20">20 × 20 mm</option><option value="25">25 × 25 mm</option><option value="30">30 × 30 mm</option><option value="custom">Personalizado</option></select></label>
      {customSize && <label className="s2-field"><span>Medida personalizada (20–50 mm)</span><input type="number" min="20" max="50" value={sizeMm} onChange={(event) => setSizeMm(Number(event.target.value))} /></label>}
      <button className="button" type="submit" disabled={busy}>{busy ? 'Generando…' : 'Generar lote y PDF'}</button>
    </form>
    {query.isLoading ? <State /> : query.isError ? <State type="error">No se pudieron cargar los lotes QR.</State> : !query.data?.length ? <State type="empty">Aún no hay lotes generados.</State> : <div className="s2-table">{query.data.map((batch) => <div key={batch.id}><span>Lote #{batch.id}<small>{batch.quantity} QR · reserva {batch.reserve_quantity} · {batch.size_mm} mm · {new Date(batch.created_at).toLocaleString('es-BO')}</small></span><button type="button" className="s2-outline" onClick={() => void download(batch.id)}>Descargar PDF</button></div>)}</div>}
  </section>;
}

export function WristbandsPage() {
  const { data: session } = useCurrentUser();
  const admin = session?.user.globalRole === 'ADMIN';
  const adminEvents = useQuery({
    queryKey: ['management', 'events', 'wristbands'],
    queryFn: () => api<Session['assignments'][number]['events'][]>('/management/events'),
    enabled: admin,
  });
  const availableEvents = admin
    ? adminEvents.data ?? []
    : (session?.assignments ?? []).filter((assignment) => assignment.status === 'ACTIVA' && assignment.role === 'SUPERVISOR' && ['MANILLAS', 'AMBOS'].includes(assignment.scope ?? '')).map((assignment) => assignment.events);
  const [selectedEventId, setSelectedEventId] = useState('');
  const currentEventId = availableEvents.find((event) => event.id === session?.currentAssignment?.events.id)?.id;
  const eventId = selectedEventId || currentEventId || (availableEvents.length === 1 ? availableEvents[0].id : undefined);
  const selectedEvent = availableEvents.find((event) => event.id === eventId);
  const [search, setSearch] = useState('');
  const [selected, setSelected] = useState<Candidate>();
  const [token, setToken] = useState('');
  const [reason, setReason] = useState('');
  const [busy, setBusy] = useState(false);
  const client = useQueryClient();
  const candidates = useQuery({
    queryKey: ['wristband-candidates', eventId, search],
    queryFn: () => api<Candidate[]>(`/management/events/${eventId}/wristbands/candidates?q=${encodeURIComponent(search)}`),
    enabled: !!eventId && search.trim().length >= 2,
  });

  async function assign() {
    if (!selected || !eventId || !token.trim()) return;
    const replacing = selected.access_credentials.length > 0;
    if (replacing && reason.trim().length < 3) return toast.error('Indica el motivo de reposición.');
    setBusy(true);
    try {
      const result = await api<{ publicCode: string }>(`/management/events/${eventId}/wristbands/${replacing ? 'replace' : 'assign'}`, {
        method: 'POST', body: JSON.stringify({ ticketId: selected.id, token: token.trim(), ...(replacing ? { reason } : {}) }),
      });
      toast.success(replacing ? `Manilla ${result.publicCode} asignada; el QR anterior fue invalidado.` : `Manilla ${result.publicCode} asignada.`);
      setToken('');
      setReason('');
      setSelected(undefined);
      await client.invalidateQueries({ queryKey: ['wristband-candidates', eventId] });
    } catch (error) { toast.error(message(error)); }
    finally { setBusy(false); }
  }

  return <AppShell><main className="s2-page wristbands-page">
    <header className="s2-heading"><div><span>SUPERVISIÓN / MANILLAS</span><h1>Asignar manilla</h1><p>{selectedEvent?.name || 'Selecciona el evento operativo'} · verifica la foto y el CI antes de confirmar.</p></div></header>
    {(admin || availableEvents.length > 1) && <label className="s2-field"><span>Evento</span><select value={eventId || ''} onChange={(event) => { setSelectedEventId(event.target.value); setSelected(undefined); setSearch(''); }}><option value="">Selecciona un evento</option>{availableEvents.map((event) => <option key={event.id} value={event.id}>{event.name}</option>)}</select></label>}
    {adminEvents.isLoading && <State />}
    {adminEvents.isError ? <State type="error">No se pudieron cargar los eventos.</State> : !adminEvents.isLoading && !availableEvents.length && <State type="empty">No tienes eventos disponibles para asignar manillas.</State>}
    <label className="s2-field"><span>Busca por nombre, correo o CI</span><input value={search} disabled={!eventId} onChange={(event) => { setSearch(event.target.value); setSelected(undefined); }} placeholder={eventId ? 'Escribe al menos 2 caracteres' : 'Selecciona primero un evento'} /></label>
    {candidates.isLoading ? <State /> : candidates.isError ? <State type="error">No se pudo buscar asistentes.</State> : candidates.isFetched && !candidates.data?.length ? <State type="empty">No hay entradas físicas aprobadas y reclamadas que coincidan con la búsqueda.</State> : <div className="wristband-list">{candidates.data?.map((candidate) => <button type="button" key={candidate.id} className={selected?.id === candidate.id ? 'active' : ''} onClick={() => { setSelected(candidate); setToken(''); setReason(''); }}><span>{candidate.users.media_assets_users_profile_photo_asset_idTomedia_assets?.url && <img src={candidate.users.media_assets_users_profile_photo_asset_idTomedia_assets.url} alt="Fotografía de perfil" />}</span><span><strong>{candidate.users.first_name} {candidate.users.last_name}</strong><small>CI {candidate.users.document_number || 'no registrado'} · {candidate.ticket_types.name} · entrada #{candidate.id}</small></span><span className="badge">{candidate.access_credentials.length ? `Manilla ${candidate.access_credentials[0].public_code}` : 'Pendiente'}</span></button>)}</div>}
    {selected && <section className="s2-card wristband-confirm"><h2>{selected.access_credentials.length ? 'Reponer manilla' : 'Confirmar asignación'}</h2><p>Comprueba que la fotografía y el CI coincidan con la persona presente. {selected.access_credentials.length ? `QR actual: ${selected.access_credentials[0].public_code}.` : ''}</p><QrScanner onScan={setToken} disabled={busy} /><label className="s2-field"><span>Token del QR físico</span><input value={token} onChange={(event) => setToken(event.target.value)} placeholder="Escanea o ingresa el token opaco" /></label>{selected.access_credentials.length > 0 && <label className="s2-field"><span>Motivo de reposición</span><input required minLength={3} maxLength={255} value={reason} onChange={(event) => setReason(event.target.value)} placeholder="Ej. manilla extraviada" /></label>}<button className="button" disabled={busy || !token.trim() || (selected.access_credentials.length > 0 && reason.trim().length < 3)} onClick={() => void assign()}>{busy ? 'Guardando…' : selected.access_credentials.length ? 'Invalidar anterior y reponer' : 'Asignar manilla'}</button></section>}
  </main></AppShell>;
}
