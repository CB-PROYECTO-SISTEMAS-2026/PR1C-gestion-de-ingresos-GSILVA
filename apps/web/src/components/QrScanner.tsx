import { useEffect, useId, useRef, useState } from 'react';
import { Camera, CameraOff, LoaderCircle } from 'lucide-react';

type Status = 'idle' | 'starting' | 'scanning' | 'error';

function cameraErrorMessage(error: unknown) {
  const text = String((error as { name?: string })?.name ?? error);
  if (/NotAllowed|Permission/i.test(text)) return 'Permiso de cámara denegado. Habilítalo en la configuración del navegador.';
  if (/NotFound|Requested device not found|OverconstrainedError/i.test(text)) return 'No se encontró una cámara disponible.';
  if (/NotReadable|TrackStart|in use/i.test(text)) return 'La cámara está siendo usada por otra aplicación.';
  return 'No se pudo abrir la cámara. Puedes ingresar el código manualmente.';
}

type Props = { onScan: (text: string) => void; disabled?: boolean };

export default function QrScanner({ onScan, disabled }: Props) {
  const [open, setOpen] = useState(false);
  const [status, setStatus] = useState<Status>('idle');
  const [error, setError] = useState('');
  const elementId = `uma-scan-${useId().replaceAll(':', '')}`;
  const callback = useRef(onScan);
  callback.current = onScan;

  useEffect(() => {
    if (!open) { setStatus((current) => current === 'error' ? current : 'idle'); return; }
    if (typeof window !== 'undefined' && !window.isSecureContext) {
      setError('La cámara solo funciona con HTTPS o localhost. Ingresa el código manualmente.');
      setStatus('error'); setOpen(false); return;
    }
    if (!navigator.mediaDevices?.getUserMedia) {
      setError('Este navegador no permite usar la cámara. Ingresa el código manualmente.');
      setStatus('error'); setOpen(false); return;
    }
    let active = true;
    let started = false;
    let scanner: import('html5-qrcode').Html5Qrcode | undefined;
    const stop = async () => {
      if (!scanner || !started) return;
      started = false;
      await scanner.stop().catch(() => undefined);
      scanner.clear();
    };
    const start = async () => {
      setError(''); setStatus('starting');
      try {
        const { Html5Qrcode } = await import('html5-qrcode');
        if (!active) return;
        scanner = new Html5Qrcode(elementId, { verbose: false });
        await scanner.start({ facingMode: 'environment' }, { fps: 10, qrbox: { width: 230, height: 230 } }, (text) => {
          if (!active) return;
          active = false;
          void stop();
          callback.current(text.trim());
          setOpen(false);
        }, () => undefined);
        started = true;
        if (!active) await stop(); else setStatus('scanning');
      } catch (reason) {
        if (!active) return;
        setError(cameraErrorMessage(reason)); setStatus('error'); setOpen(false);
      }
    };
    void start();
    return () => { active = false; void stop(); };
  }, [open, elementId]);

  return <div className="qr-scanner">
    <div className="qr-scanner-bar">
      <button type="button" className="s2-outline" disabled={disabled && !open} onClick={() => { setError(''); setOpen((value) => !value); }}>
        {open ? <><CameraOff size={17} /> Detener cámara</> : <><Camera size={17} /> {status === 'error' ? 'Reintentar cámara' : 'Escanear con cámara'}</>}
      </button>
      <span className={`qr-scanner-status is-${status}`} role="status">
        {status === 'starting' && <><LoaderCircle className="spin" size={15} /> Solicitando cámara…</>}
        {status === 'scanning' && 'Cámara activa · apunta al código QR'}
        {status === 'idle' && 'Cámara apagada'}
        {status === 'error' && 'Cámara no disponible'}
      </span>
    </div>
    {open && <div id={elementId} className="qr-scanner-view" />}
    {error && <p role="alert" className="s2-alert">{error}</p>}
  </div>;
}
