import { useEffect, useRef, useState } from 'react';
import { useMutation } from '@tanstack/react-query';
import { Camera, CameraOff, DoorOpen, LogOut, ScanLine } from 'lucide-react';
import { toast } from 'sonner';
import { api } from '../api/client';
import { useCurrentUser } from '../api/queries';
import AppShell from '../components/AppShell';
import { Button, State } from '../components/ui';

type TransitionResult = { authorized: boolean; action: 'ENTRY' | 'EXIT'; presenceStatus: string; reason?: string | null; user: { firstName: string; lastName: string; documentNumber?: string | null; photoUrl?: string | null }; credential: { publicCode: string }; log: { created_at: string } };
export default function AccessTransitionPage() {
  const { data: session } = useCurrentUser();
  const eventId = session?.currentAssignment?.events.id ?? '';
  const [action, setAction] = useState<'ENTRY' | 'EXIT'>('ENTRY');
  const [token, setToken] = useState('');
  const [cameraOn, setCameraOn] = useState(false);
  const [result, setResult] = useState<TransitionResult | null>(null);
  const video = useRef<HTMLVideoElement>(null);
  const transition = useMutation({ mutationFn: () => api<TransitionResult>(`/supervisor/access/events/${eventId}/transition`, { method: 'POST', body: JSON.stringify({ token, action }) }), onSuccess: data => { setResult(data); setToken(''); data.authorized ? toast.success(action === 'ENTRY' ? 'Entrada registrada.' : 'Salida registrada.') : toast.error(data.reason || 'Movimiento rechazado.'); }, onError: (error: Error) => { setResult(null); toast.error(error.message || 'No se pudo validar el QR.'); } });
  useEffect(() => {
    if (!cameraOn) return;
    let stream: MediaStream | undefined; let timer: number | undefined; let disposed = false;
    const start = async () => { try {
      const BarcodeDetector = (window as any).BarcodeDetector;
      if (!BarcodeDetector) { toast.error('El navegador no admite lectura QR por cámara. Usa un lector QR o escribe el código.'); setCameraOn(false); return; }
      stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: 'environment' } });
      if (disposed || !video.current) { stream.getTracks().forEach(track => track.stop()); return; }
      video.current.srcObject = stream; await video.current.play(); const detector = new BarcodeDetector({ formats: ['qr_code'] });
      timer = window.setInterval(async () => { if (!video.current || disposed) return; const codes = await detector.detect(video.current).catch(() => []); if (codes[0]?.rawValue) { setToken(codes[0].rawValue); setCameraOn(false); } }, 350);
    } catch { toast.error('No se pudo abrir la cámara. Revisa sus permisos.'); setCameraOn(false); } };
    void start(); return () => { disposed = true; if (timer) window.clearInterval(timer); stream?.getTracks().forEach(track => track.stop()); };
  }, [cameraOn]);

  return <AppShell><main className="wristbands-page"><header><span>SUPERVISIÓN · ACCESOS</span><h1>Salida y reingreso</h1><p>Registra cada movimiento y conserva el estado real de presencia del asistente.</p></header>
    {!eventId ? <State type="error">Selecciona una asignación de Supervisor de Accesos para un evento.</State> : <><p className="wristband-event">Evento: <strong>{session?.currentAssignment?.events.name}</strong></p>
      <div className="access-transition-actions"><button type="button" className={action === 'ENTRY' ? 'selected' : ''} onClick={() => { setAction('ENTRY'); setResult(null); }}><DoorOpen/>Registrar entrada</button><button type="button" className={action === 'EXIT' ? 'selected' : ''} onClick={() => { setAction('EXIT'); setResult(null); }}><LogOut/>Registrar salida</button></div>
      <section className="entry-scan-card"><label>Token del QR<input autoFocus value={token} onChange={e => { setToken(e.target.value); setResult(null); }} onKeyDown={e => { if (e.key === 'Enter' && token.trim() && !transition.isPending) transition.mutate(); }} placeholder="Escanea con cámara o con lector QR"/></label>
        <div className="wristband-scan-actions"><button type="button" className="button secondary" onClick={() => setCameraOn(value => !value)}>{cameraOn ? <CameraOff size={17}/> : <Camera size={17}/>} {cameraOn ? 'Detener cámara' : 'Escanear con cámara'}</button><Button type="button" busy={transition.isPending} disabled={!token.trim()} onClick={() => transition.mutate()}><ScanLine size={17}/> Validar y registrar</Button></div>
        {cameraOn && <video className="qr-scanner-view" ref={video} muted playsInline aria-label="Vista de cámara para escanear QR"/>}
      </section>
      {result && <section className={`entry-scan-result ${result.authorized ? 'authorized' : 'rejected'}`}>{result.user.photoUrl && <img src={result.user.photoUrl} alt="Fotografía del asistente"/>}<div><strong>{result.user.firstName} {result.user.lastName}</strong><p>{result.authorized ? `${action === 'ENTRY' ? 'Entrada' : 'Salida'} autorizada · ${result.presenceStatus}` : result.reason}</p>{result.user.documentNumber && <small>CI: {result.user.documentNumber}</small>}<small>QR: {result.credential.publicCode}</small><small>{new Intl.DateTimeFormat('es-BO',{dateStyle:'medium',timeStyle:'short'}).format(new Date(result.log.created_at))}</small></div></section>}
    </>}</main></AppShell>;
}
