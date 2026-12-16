import { useEffect, useRef, useState } from 'react';
import { CheckCircle2, LoaderCircle, ScanFace, TriangleAlert } from 'lucide-react';
import { FileField } from './ui';
import { analyzeFace, type FaceCheck } from './face-check';

export type { FaceCheck };

export default function FacePhotoField({ onChange, required = true }: { onChange: (file: File | undefined, check: FaceCheck) => void; required?: boolean }) {
  const [preview, setPreview] = useState<string>();
  const [check, setCheck] = useState<FaceCheck>({ status: 'idle', message: required ? 'Sube una fotografía frontal y reciente de tu rostro.' : 'Fotografía recomendada para tu credencial de personal.' });
  const run = useRef(0);
  const notify = useRef(onChange);
  notify.current = onChange;
  useEffect(() => () => { if (preview) URL.revokeObjectURL(preview); }, [preview]);
  async function select(file: File) {
    const id = ++run.current;
    setPreview(URL.createObjectURL(file));
    const checking: FaceCheck = { status: 'checking', message: 'Verificando que se vea tu rostro…' };
    setCheck(checking); notify.current(undefined, checking);
    const result = await analyzeFace(file);
    if (id !== run.current) return;
    setCheck(result);
    notify.current(result.status === 'ok' || result.status === 'unavailable' ? file : undefined, result);
  }
  const Icon = check.status === 'ok' ? CheckCircle2 : check.status === 'checking' ? LoaderCircle : check.status === 'idle' ? ScanFace : TriangleAlert;
  return <div className="face-capture">
    <FileField preview={preview} onChange={file => void select(file)} />
    <div className="ds-stack" style={{ gap: 8 }}>
      <b>Fotografía de identidad{required ? ' *' : ''}</b>
      <p className={`face-status ${check.status === 'ok' ? 'ok' : check.status === 'invalid' ? 'bad' : 'wait'}`} role="status" aria-live="polite"><Icon size={17} className={check.status === 'checking' ? 'spin' : undefined} aria-hidden />{check.message}</p>
      <ul className="face-notice">
        <li>Tu fotografía será utilizada para verificar tu identidad durante el evento.</li>
        <li>Debes utilizar una fotografía real y reciente de tu rostro.</li>
        <li>Si la fotografía no corresponde a tu identidad, el personal podrá impedir tu acceso.</li>
      </ul>
      <small className="field-hint">El análisis se hace en tu dispositivo: no se reconoce a la persona ni se guardan datos biométricos.</small>
    </div>
  </div>;
}
