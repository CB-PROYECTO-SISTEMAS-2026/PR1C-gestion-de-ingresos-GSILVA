import { useEffect, useRef, useState } from 'react';
import { useMutation } from '@tanstack/react-query';
import { Camera, CameraOff, DoorOpen, ScanLine } from 'lucide-react';
import { toast } from 'sonner';
import { api } from '../api/client';
import { useCurrentUser } from '../api/queries';
import AppShell from '../components/AppShell';
import { State } from '../components/ui';

type ScanResult = { authorized: boolean; action?: string; reason?: string; presenceStatus?: string; credential?: { publicCode: string }; user?: { firstName: string; lastName: string; documentNumber?: string | null; photoUrl?: string | null }; log?: { created_at: string } };
export default function EntryScanPage() {
  const { data: session } = useCurrentUser();
  const eventId = session?.currentAssignment?.events.id ?? '';
  const [token, setToken] = useState('');
  const [cameraOn, setCameraOn] = useState(false);
  const [result, setResult] = useState<ScanResult | null>(null);
  const video = useRef<HTMLVideoElement>(null);
  const scan = useMutation({ mutationFn: () => api<ScanResult>(`/supervisor/access/events/${eventId}/scans`, { method: 'POST', body: JSON.stringify({ token }) }), onSuccess: data => { setResult(data); setToken(''); data.authorized ? toast.success('Entrada registrada.') : toast.error(data.reason || 'Entrada rechazada.'); }, onError: (error: Error) => { setResult(null); toast.error(error.message || 'No se pudo validar el QR.'); } });
  useEffect(() => {
    if (!cameraOn) return;
    let stream: MediaStream | undefined; let timer: number | undefined; let disposed = false;
    const start = async () => { try {
      const BarcodeDetector = (window as any).BarcodeDetector;
      if (!BarcodeDetector) { toast.error('Este navegador no admite lectura QR por cámara. Usa un lector QR o escribe el código.'); setCameraOn(false); return; }
      stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: 'environment' } });
      if (disposed || !video.current) { stream.getTracks().forEach(track => track.stop()); return; }
      video.current.srcObject = stream; await video.current.play(); const detector = new BarcodeDetector({ formats: ['qr_code'] });
      timer = window.setInterval(async () => { if (!video.current || disposed) return; const codes = await detector.detect(video.current).catch(() => []); if (codes[0]?.rawValue) { setToken(codes[0].rawValue); setCameraOn(false); } }, 350);
    } catch { toast.error('No se pudo abrir la cámara. Revisa el permiso del navegador.'); setCameraOn(false); } };
    void start(); return () => { disposed = true; if (timer) window.clearInterval(timer); stream?.getTracks().forEach(track => track.stop()); };
  }, [cameraOn]);

  return <AppShell><main className="wristbands-page"><header><span>SUPERVISIÓN · ACCESOS</span><h1>Registrar entrada</h1><p>Escanea la credencial para verificar el evento, la entrada, la identidad y el estado de acceso.</p></header>
    {!eventId ? <State type="error">Selecciona una asignación de Supervisor de Accesos para un evento.</State> : <><p className="wristband-event">Evento: <strong>{session?.currentAssignment?.events.name}</strong></p>
      <section className="entry-scan-card"><label>Token del QR<input autoFocus value={token} onChange={e => { setToken(e.target.value); setResult(null); }} onKeyDown={e => { if (e.key === 'Enter' && token.trim() && !scan.isPending) scan.mutate(); }} placeholder="Escanea con cámara o con lector QR"/></label>
        <div className="wristband-scan-actions"><button type="button" className="button secondary" onClick={() => setCameraOn(value => !value)}>{cameraOn ? <CameraOff size={17}/> : <Camera size={17}/>} {cameraOn ? 'Detener cámara' : 'Escanear con cámara'}</button><button type="button" className="button" disabled={!token.trim() || scan.isPending} onClick={() => scan.mutate()}><ScanLine size={17}/>{scan.isPending ? 'Validando…' : 'Validar y registrar entrada'}</button></div>
        {cameraOn && <video className="qr-scanner-view" ref={video} muted playsInline aria-label="Vista de cámara para escanear QR"/>}
      </section>
      {result && <section className={`entry-scan-result ${result.authorized ? 'authorized' : 'rejected'}`}>{result.user?.photoUrl && <img src={result.user.photoUrl} alt="Fotografía de la persona"/>}<div><strong>{result.user ? `${result.user.firstName} ${result.user.lastName}` : 'Resultado de validación'}</strong><p>{result.authorized ? <><DoorOpen size={16}/> Entrada autorizada · {result.presenceStatus}</> : result.reason}</p>{result.user?.documentNumber && <small>CI: {result.user.documentNumber}</small>}{result.credential?.publicCode && <small>QR: {result.credential.publicCode}</small>}{result.log?.created_at && <small>{new Intl.DateTimeFormat('es-BO',{dateStyle:'medium',timeStyle:'short'}).format(new Date(result.log.created_at))}</small>}</div></section>}
    </>}</main></AppShell>;
}
