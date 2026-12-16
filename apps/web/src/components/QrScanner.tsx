import { useEffect, useId, useRef, useState } from 'react';
import { Camera, CameraOff, LoaderCircle } from 'lucide-react';

type Status = 'idle' | 'starting' | 'scanning' | 'error';

/** Traduce los fallos de getUserMedia/html5-qrcode a una indicación accionable para el personal. */
function cameraErrorMessage(error: unknown) {
  const text = String((error as { name?: string })?.name ?? error);
  if (/NotAllowed|Permission/i.test(text)) return 'Permiso de cámara denegado. Habilítalo en la configuración del navegador y vuelve a intentarlo.';
  if (/NotFound|Requested device not found|OverconstrainedError/i.test(text)) return 'No se encontró una cámara disponible en este dispositivo.';
  if (/NotReadable|TrackStart|in use/i.test(text)) return 'La cámara está siendo usada por otra aplicación. Ciérrala y vuelve a intentarlo.';
  return 'No se pudo abrir la cámara. Puedes ingresar el código manualmente.';
}

function cameraUnavailableReason() {
  if (typeof window !== 'undefined' && !window.isSecureContext) return 'La cámara solo funciona con HTTPS o desde localhost. Ingresa el código manualmente.';
  if (typeof navigator === 'undefined' || !navigator.mediaDevices?.getUserMedia) return 'Este navegador no permite usar la cámara. Ingresa el código manualmente.';
  return null;
}

type Props = {
  onScan: (text: string) => void;
  /** Control externo opcional: permite al padre reabrir la cámara tras procesar una lectura. */
  open?: boolean;
  onOpenChange?: (open: boolean) => void;
  disabled?: boolean;
};

/**
 * Escáner de cámara. Entrega una sola lectura por apertura y se cierra solo, para que una misma
 * credencial frente a la cámara no dispare varias solicitudes al backend.
 */
export default function QrScanner({ onScan, open: controlledOpen, onOpenChange, disabled }: Props) {
  const [internalOpen, setInternalOpen] = useState(false);
  const open = controlledOpen ?? internalOpen;
  const setOpen = (value: boolean) => { setInternalOpen(value); onOpenChange?.(value); };
  const [status, setStatus] = useState<Status>('idle');
  const [error, setError] = useState('');
  const elementId = `qpass-scan-${useId().replaceAll(':', '')}`;
  const callback = useRef(onScan);
  callback.current = onScan;
  const close = useRef(setOpen);
  close.current = setOpen;

  useEffect(() => {
    if (!open) { setStatus((current) => current === 'error' ? current : 'idle'); return; }
    const unavailable = cameraUnavailableReason();
    if (unavailable) { setError(unavailable); setStatus('error'); close.current(false); return; }
    let active = true;
    let scanner: import('html5-qrcode').Html5Qrcode | undefined;
    let started = false;
    async function stop() {
      if (!scanner || !started) return;
      started = false;
      await scanner.stop().catch(() => undefined);
      scanner.clear();
    }
    async function start() {
      setError('');
      setStatus('starting');
      try {
        const { Html5Qrcode } = await import('html5-qrcode');
        if (!active) return;
        scanner = new Html5Qrcode(elementId, { verbose: false });
        await scanner.start({ facingMode: 'environment' }, { fps: 10, qrbox: { width: 230, height: 230 } }, (text) => {
          if (!active) return;
          active = false;
          void stop();
          callback.current(text.trim());
          close.current(false);
        }, () => undefined);
        started = true;
        if (!active) await stop(); else setStatus('scanning');
      } catch (reason) {
        if (!active) return;
        setError(cameraErrorMessage(reason));
        setStatus('error');
        close.current(false);
      }
    }
    void start();
    return () => {
      active = false;
      void stop();
    };
  }, [open, elementId]);

  return <div className="qr-scanner">
    <div className="qr-scanner-bar">
      <button type="button" className="s2-outline" disabled={disabled && !open} onClick={() => { setError(''); setOpen(!open); }}>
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
