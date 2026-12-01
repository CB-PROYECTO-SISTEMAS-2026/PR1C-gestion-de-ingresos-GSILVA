import { useEffect, useRef, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Camera, CameraOff, CheckCircle2, Search, Ticket, UserRound } from 'lucide-react';
import { toast } from 'sonner';
import { api } from '../api/client';
import { useCurrentUser } from '../api/queries';
import AppShell from '../components/AppShell';
import { State } from '../components/ui';

type AttendeeTicket = { id: string; beneficiaryEmail: string; ticketType: string; user: { id: string; first_name: string; last_name: string; email: string; document_number: string | null; media_assets_users_profile_photo_asset_idTomedia_assets: { url: string } | null }; credential: { id: string; public_code: string; status: string } | null };
export default function WristbandAssignmentPage() {
  const { data: session } = useCurrentUser();
  const client = useQueryClient();
  const eventId = session?.currentAssignment?.events.id ?? '';
  const [query, setQuery] = useState('');
  const [selected, setSelected] = useState<AttendeeTicket | null>(null);
  const [code, setCode] = useState('');
  const [cameraOn, setCameraOn] = useState(false);
  const video = useRef<HTMLVideoElement>(null);
  const search = useQuery({ queryKey: ['wristband-tickets', eventId, query], enabled: !!eventId && query.trim().length >= 2, queryFn: () => api<AttendeeTicket[]>(`/supervisor/wristbands/events/${eventId}/tickets?q=${encodeURIComponent(query)}`) });
  const assign = useMutation({ mutationFn: () => api(`/supervisor/wristbands/events/${eventId}/tickets/${selected!.id}/assign`, { method: 'POST', body: JSON.stringify({ publicCode: code }) }), onSuccess: () => { toast.success('Manilla asignada a la entrada.'); setCode(''); setSelected(null); client.invalidateQueries({ queryKey: ['wristband-tickets', eventId] }); }, onError: (error: Error) => toast.error(error.message || 'No se pudo asignar la manilla.') });
  const replace = useMutation({ mutationFn: () => api(`/supervisor/wristbands/events/${eventId}/tickets/${selected!.id}/replace`, { method: 'POST', body: JSON.stringify({ publicCode: code }) }), onSuccess: () => { toast.success('Manilla repuesta. El QR anterior quedó invalidado.'); setCode(''); setSelected(null); client.invalidateQueries({ queryKey: ['wristband-tickets', eventId] }); }, onError: (error: Error) => toast.error(error.message || 'No se pudo reponer la manilla.') });

  useEffect(() => {
    if (!cameraOn) return;
    let stream: MediaStream | undefined;
    let timer: number | undefined;
    let disposed = false;
    const start = async () => {
      try {
        const BarcodeDetector = (window as any).BarcodeDetector;
        if (!BarcodeDetector) { toast.error('Este navegador no admite lectura QR por cámara. Usa un lector QR o escribe el código.'); setCameraOn(false); return; }
        stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: 'environment' } });
        if (disposed || !video.current) { stream.getTracks().forEach(track => track.stop()); return; }
        video.current.srcObject = stream;
        await video.current.play();
        const detector = new BarcodeDetector({ formats: ['qr_code'] });
        timer = window.setInterval(async () => {
          if (!video.current || disposed) return;
          const codes = await detector.detect(video.current).catch(() => []);
          if (codes[0]?.rawValue) { setCode(codes[0].rawValue); setCameraOn(false); }
        }, 350);
      } catch { toast.error('No se pudo abrir la cámara. Revisa el permiso del navegador.'); setCameraOn(false); }
    };
    void start();
    return () => { disposed = true; if (timer) window.clearInterval(timer); stream?.getTracks().forEach(track => track.stop()); };
  }, [cameraOn]);

  return <AppShell><main className="wristbands-page"><header><span>SUPERVISIÓN · MANILLAS</span><h1>Asignar manilla</h1><p>Busca al beneficiario, confirma su fotografía y enlaza un QR disponible con su entrada.</p></header>
    {!eventId ? <State type="error">Selecciona una asignación de Supervisor de Manillas para un evento.</State> : <>
      <p className="wristband-event">Evento: <strong>{session?.currentAssignment?.events.name}</strong></p>
      <label className="wristband-search"><Search size={18}/><input value={query} onChange={e => { setQuery(e.target.value); setSelected(null); }} placeholder="Nombre, correo o CI del beneficiario"/><button type="button" onClick={() => search.refetch()} disabled={query.trim().length < 2}><Search size={16}/>Buscar</button></label>
      {search.isLoading ? <State/> : search.isError ? <State type="error">No se pudieron buscar entradas aprobadas.</State> : query.trim().length >= 2 && !search.data?.length ? <State type="empty">No encontramos entradas aprobadas para ese beneficiario.</State> : <section className="wristband-list">{search.data?.map(ticket => <button type="button" key={ticket.id} className={selected?.id === ticket.id ? 'active' : ''} onClick={() => setSelected(ticket)}>
        {ticket.user.media_assets_users_profile_photo_asset_idTomedia_assets?.url ? <img src={ticket.user.media_assets_users_profile_photo_asset_idTomedia_assets.url} alt="Fotografía del beneficiario"/> : <span className="wristband-avatar"><UserRound/></span>}
        <span><strong>{ticket.user.first_name} {ticket.user.last_name}</strong><small>CI: {ticket.user.document_number || 'No registrado'} · {ticket.user.email}</small><small>{ticket.ticketType} · Entrada #{ticket.id}</small></span>
        {ticket.credential ? <small>QR asignado: {ticket.credential.public_code}</small> : <Ticket size={18}/>}
      </button>)}</section>}
      {selected && <section className="wristband-confirm"><h2>Verifica identidad y escanea el QR</h2><p>{selected.user.first_name} {selected.user.last_name} · CI {selected.user.document_number || 'sin CI'}</p>
        {selected.credential && <p className="wristband-current-credential">QR actual: <strong>{selected.credential.public_code}</strong>. Al reponerlo, el actual será invalidado y la entrada conservará su historial.</p>}
        <label>Código QR de la manilla<input autoFocus value={code} onChange={e => setCode(e.target.value)} placeholder="Escanea con lector o ingresa el código QR"/></label>
        <div className="wristband-scan-actions"><button type="button" className="button secondary" onClick={() => setCameraOn(value => !value)}>{cameraOn ? <CameraOff size={17}/> : <Camera size={17}/>} {cameraOn ? 'Detener cámara' : 'Escanear con cámara'}</button>{selected.credential ? <button type="button" className="button" disabled={!code.trim() || replace.isPending} onClick={() => replace.mutate()}><CheckCircle2 size={17}/>{replace.isPending ? 'Reponiendo…' : 'Invalidar anterior y reponer'}</button> : <button type="button" className="button" disabled={!code.trim() || assign.isPending} onClick={() => assign.mutate()}><CheckCircle2 size={17}/>{assign.isPending ? 'Asignando…' : 'Confirmar asignación'}</button>}</div>
        {cameraOn && <video className="qr-scanner-view" ref={video} muted playsInline aria-label="Vista de cámara para escanear QR"/>}
      </section>}
    </>}</main></AppShell>;
}
