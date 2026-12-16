import { useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { toast } from 'sonner';
import { api, ApiError } from '../api/client';
import { useCurrentUser } from '../api/queries';
import AppShell from '../components/AppShell';
import QrScanner from '../components/QrScanner';
import { Badge, Callout, State } from '../components/ui';
import OperationGate from '../components/OperationGate';

const message = (error: unknown) => error instanceof ApiError ? error.message : 'No se pudo completar la operación.';
type Batch = { id: string; quantity: number; reserve_quantity: number; size_mm: string; created_at: string };
type Candidate = {
  id: string;
  beneficiary_name: string;
  ticket_types: { name: string };
  users: { first_name: string; last_name: string; document_number: string; media_assets_users_profile_photo_asset_idTomedia_assets?: { url: string } };
  access_credentials: { id: string; public_code: string }[];
};

export function VirtualPass({ ticketId }: { ticketId: string }) {
  const [image, setImage] = useState('');
  const [code, setCode] = useState('');
  const [token, setToken] = useState('');
  const [busy, setBusy] = useState(false);
  // Permite operar sin cámara (lector externo o demostración en un solo equipo): el personal pega este código.
  async function copyToken() {
    try { await navigator.clipboard.writeText(token); toast.success('Código del QR copiado.'); }
    catch { toast.error('No se pudo copiar; usa la cámara o un lector.'); }
  }
  async function show() {
    setBusy(true);
    try {
      const credential = await api<{ publicCode: string; token: string }>(`/tickets/${ticketId}/credential`);
      const { default: QRCode } = await import('qrcode');
      setImage(await QRCode.toDataURL(credential.token, { width: 300, margin: 2, errorCorrectionLevel: 'M' }));
      setCode(credential.publicCode);
      setToken(credential.token);
    } catch (error) { toast.error(message(error)); }
    finally { setBusy(false); }
  }
  return image ? <div className="virtual-pass">
    <img src={image} alt={`QR de acceso ${code}`} />
    <strong>{code}</strong>
    <button type="button" className="s2-outline" onClick={() => void copyToken()}>Copiar código del QR</button>
    <button type="button" className="s2-text" onClick={() => { setImage(''); setCode(''); setToken(''); }}>Ocultar QR</button>
  </div> : <button type="button" className="s2-outline" disabled={busy} onClick={show}>{busy ? 'Preparando QR…' : 'Mostrar QR de acceso'}</button>;
}

export function PhysicalBatches({ eventId }: { eventId: string }) {
  const [requestedQuantity, setRequestedQuantity] = useState(500);
  const [reserveQuantity, setReserveQuantity] = useState(0);
  const [sizeMm, setSizeMm] = useState(30);
  const [customSize, setCustomSize] = useState(false);
  const [busy, setBusy] = useState(false);
  const query = useQuery({ queryKey: ['qr-batches', eventId], queryFn: () => api<{ batches: Batch[]; confirmed: number; generated: number; pending: number }>(`/management/events/${eventId}/qr-batches`) });
  const client = useQueryClient();
  async function create() {
    setBusy(true);
    try {
      const batch = await api<Batch>(`/management/events/${eventId}/qr-batches`, { method: 'POST', body: JSON.stringify({ requestedQuantity, reserveQuantity, sizeMm }) });
      await client.invalidateQueries({ queryKey: ['qr-batches', eventId] });
      toast.success(`Lote de ${batch.quantity} QR creado. La reserva adicional no ocupa aforo.`);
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
      link.download = `qpass-lote-${batchId}.pdf`;
      link.click();
      setTimeout(() => URL.revokeObjectURL(url), 60_000);
    } catch { toast.error('No se pudo descargar el PDF. Puedes reintentar desde el listado.'); }
  }
  return <section className="s2-panel">
    <h2>Manillas y lotes QR</h2>
    <p>Genera los QR físicos para entradas confirmadas y una reserva adicional. Los QR de reserva no consumen aforo.</p>
    <p>Entradas físicas pendientes: <b>{query.data?.pending ?? '—'}</b> · Generadas: <b>{query.data?.generated ?? '—'}</b> · Máximo por lote: 500.</p>
    <div className="s2-line">
      <label className="s2-field"><span>Cantidad a generar</span><input type="number" min="1" max="500" value={requestedQuantity} onChange={(e) => setRequestedQuantity(Number(e.target.value))} /></label>
      <label className="s2-field"><span>QR adicionales de reserva</span><input type="number" min="0" max="500" value={reserveQuantity} onChange={(e) => setReserveQuantity(Number(e.target.value))} /></label>
      <label className="s2-field"><span>Tamaño del QR impreso (cuadrado)</span><select value={customSize ? 'custom' : String(sizeMm)} onChange={(e) => { if (e.target.value === 'custom') { setCustomSize(true); setSizeMm(35); } else { setCustomSize(false); setSizeMm(Number(e.target.value)); } }}><option value="20">2 × 2 cm · compacto</option><option value="25">2,5 × 2,5 cm</option><option value="30">3 × 3 cm · recomendado</option><option value="40">4 × 4 cm · máxima lectura</option><option value="custom">Personalizado</option></select></label>
      {customSize && <label className="s2-field"><span>Lado del cuadrado en cm (2 a 5)</span><input type="number" min="2" max="5" step="0.1" value={sizeMm / 10} onChange={(e) => setSizeMm(Math.round(Number(e.target.value) * 10))} /></label>}
      <button type="button" className="button" onClick={create} disabled={busy || sizeMm < 20 || sizeMm > 50 || requestedQuantity < 1 || requestedQuantity > 500 || requestedQuantity > (query.data?.pending ?? 0) + reserveQuantity}>{busy ? 'Generando…' : 'Generar lote y PDF'}</button>
    </div>
    <p className="s2-note">Cada QR se imprime cuadrado, con zona de silencio de 4 módulos, alto contraste, código legible debajo y guía de corte. Prueba la lectura con un teléfono antes de imprimir el lote completo; 2 cm solo se recomienda para impresoras de buena resolución.</p>
    {query.isLoading ? <State /> : query.isError ? <State type="error">No se pudieron cargar los lotes.</State> : !query.data?.batches.length ? <State type="empty">Aún no hay lotes generados.</State> : <div className="s2-table">{query.data.batches.map((batch) => <div key={batch.id}><span>Lote #{batch.id}<small>{batch.quantity} QR · reserva {batch.reserve_quantity} · {(Number(batch.size_mm) / 10).toLocaleString('es-BO')} × {(Number(batch.size_mm) / 10).toLocaleString('es-BO')} cm · {new Date(batch.created_at).toLocaleString('es-BO', { dateStyle: 'medium', timeStyle: 'short', hourCycle: 'h23', timeZone: 'America/La_Paz' })}</small></span><button type="button" className="s2-outline" onClick={() => void download(batch.id)}>Descargar PDF</button></div>)}</div>}
  </section>;
}

export function WristbandsPage() {
  const { data: session } = useCurrentUser();
  // Puesto de manillas del evento de trabajo actual. Administración supervisa desde el evento, no entrega manillas.
  const current = session?.currentAssignment;
  const selectedEvent = current?.role === 'SUPERVISOR' && ['MANILLAS', 'AMBOS'].includes(current.scope || '') ? current.events : undefined;
  const eventId = selectedEvent?.id;
  const [search, setSearch] = useState('');
  const [selected, setSelected] = useState<Candidate>();
  const [token, setToken] = useState('');
  const [reason, setReason] = useState('');
  const [busy, setBusy] = useState(false);
  const client = useQueryClient();
  const candidates = useQuery({ queryKey: ['wristband-candidates', eventId, search], queryFn: () => api<Candidate[]>(`/management/events/${eventId}/wristbands/candidates?q=${encodeURIComponent(search)}`), enabled: !!eventId && search.trim().length >= 2 });
  async function assign() {
    if (!selected || !eventId || !token) return;
    const replacing = selected.access_credentials.length > 0;
    if (replacing && reason.trim().length < 3) return toast.error('Indica el motivo de reposición.');
    setBusy(true);
    try {
      await api(`/management/events/${eventId}/wristbands/${replacing ? 'replace' : 'assign'}`, { method: 'POST', body: JSON.stringify({ ticketId: selected.id, token: token.trim(), ...(replacing ? { reason } : {}) }) });
      toast.success(replacing ? 'Manilla repuesta. El QR anterior quedó invalidado.' : 'Manilla asignada.');
      setToken(''); setReason(''); setSelected(undefined);
      await client.invalidateQueries({ queryKey: ['wristband-candidates', eventId] });
    } catch (error) { toast.error(message(error)); }
    finally { setBusy(false); }
  }
  async function invalidateOnly() {
    if (!selected || !eventId || reason.trim().length < 3) return;
    setBusy(true);
    try {
      await api(`/management/events/${eventId}/wristbands/invalidate`, { method: 'POST', body: JSON.stringify({ ticketId: selected.id, reason: reason.trim() }) });
      toast.success('Manilla invalidada. La entrada puede recibir una nueva cuando haya un QR disponible.');
      setToken(''); setReason(''); setSelected(undefined);
      await client.invalidateQueries({ queryKey: ['wristband-candidates', eventId] });
    } catch (error) { toast.error(message(error)); }
    finally { setBusy(false); }
  }
  return <AppShell><div className="s2-page wristbands-page">
    <header className="s2-heading"><div><span>SUPERVISIÓN / MANILLAS</span><h1>Asignar manilla</h1><p>{selectedEvent?.name ?? 'Sin evento de trabajo'} · verifica la foto y el CI antes de confirmar.</p></div></header>
    {!eventId ? <State type="empty">No tienes una asignación de supervisor de manillas.</State> : <OperationGate>
    {selectedEvent?.access_mode === 'VIRTUAL_QR' && <Callout tone="info">El evento usa QR virtual para entradas nuevas. Las entradas físicas aprobadas previamente todavía pueden recibir manilla.</Callout>}
    <label className="s2-field"><span>Busca por nombre, correo o CI</span><input value={search} disabled={!eventId} onChange={(e) => { setSearch(e.target.value); setSelected(undefined); }} placeholder={eventId ? 'Escribe al menos 2 caracteres' : 'Selecciona primero un evento'} /></label>
    {candidates.isLoading ? <State /> : candidates.isError ? <State type="error">No se pudo buscar asistentes.</State> : candidates.isFetched && !candidates.data?.length ? <State type="empty">No hay entradas físicas aprobadas y reclamadas que coincidan con la búsqueda.</State> : <div className="wristband-list">{candidates.data?.map((candidate) => <button type="button" key={candidate.id} className={selected?.id === candidate.id ? 'active' : ''} onClick={() => { setSelected(candidate); setToken(''); }}><span>{candidate.users.media_assets_users_profile_photo_asset_idTomedia_assets?.url && <img src={candidate.users.media_assets_users_profile_photo_asset_idTomedia_assets.url} alt="Fotografía de perfil" />}</span><span><strong>{candidate.users.first_name} {candidate.users.last_name}</strong><small>CI {candidate.users.document_number} · {candidate.ticket_types.name} · entrada #{candidate.id}</small></span><Badge>{candidate.access_credentials.length ? 'ASIGNADA' : 'PENDIENTE'}</Badge></button>)}</div>}
    {selected && <section className="s2-panel wristband-confirm"><h2>{selected.access_credentials.length ? 'Reponer manilla' : 'Confirmar asignación'}</h2><p>Comprueba que la fotografía y el CI coincidan con la persona presente. {selected.access_credentials.length ? `Manilla actual: ${selected.access_credentials[0].public_code}` : ''}</p><QrScanner onScan={setToken} /><label className="s2-field"><span>Código del QR de la manilla</span><input value={token} onChange={(e) => setToken(e.target.value)} placeholder="Escanea o pega el código impreso" /></label>{selected.access_credentials.length > 0 && <label className="s2-field"><span>Motivo de reposición</span><input value={reason} onChange={(e) => setReason(e.target.value)} placeholder="Ej. manilla extraviada" /></label>}<button className="button" disabled={busy || !token || (selected.access_credentials.length > 0 && reason.trim().length < 3)} onClick={() => void assign()}>{busy ? 'Guardando…' : selected.access_credentials.length ? 'Invalidar anterior y reponer' : 'Asignar manilla'}</button>{selected.access_credentials.length > 0 && <p className="s2-note">¿No hay una manilla de reemplazo a mano? <button type="button" className="s2-text" disabled={busy || reason.trim().length < 3} onClick={() => void invalidateOnly()}>Solo invalidar la actual</button> para que nadie pueda usarla.</p>}</section>}
    </OperationGate>}
  </div></AppShell>;
}
