import { useEffect, useRef, useState } from 'react';
import { CheckCircle2, DoorOpen, LogOut, ShieldAlert, ShieldCheck, UserRoundCheck } from 'lucide-react';

const points = [
  [UserRoundCheck, 'Tu foto aparece en la pantalla de la puerta: nadie más puede entrar con tu entrada.'],
  [ShieldCheck, 'Una entrada copiada, de otro evento o de otra jornada no pasa.'],
  [DoorOpen, 'Puedes salir y volver a entrar en la misma jornada.'],
] as const;

type Scan = { name: string; photo: string; ci: string; ticket: string; code: string; result: 'ENTRY' | 'EXIT' | 'DENIED'; message: string };
const scans: Scan[] = [
  { name: 'Ana Rojas', photo: '/assets/landing/face-ana.jpg', ci: '7845120 LP', ticket: 'Full Pass 3 días', code: 'V-1042', result: 'ENTRY', message: 'Entrada registrada · Día 2' },
  { name: 'Mateo Quispe', photo: '/assets/landing/face-mateo.jpg', ci: '6120452 LP', ticket: 'General Día 1', code: 'E1-00037', result: 'DENIED', message: 'Acceso denegado · la entrada no incluye esta jornada' },
  { name: 'Carla Méndez', photo: '/assets/landing/face-carla.jpg', ci: '6120450 CB', ticket: 'VIP Full Pass', code: 'E1-00004', result: 'ENTRY', message: 'Entrada registrada · Zona VIP' },
  { name: 'Jorge Salazar', photo: '/assets/landing/face-jorge.jpg', ci: '6120460 CB', ticket: 'General Día 2', code: 'E1-00019', result: 'EXIT', message: 'Salida registrada · puede reingresar' },
];

/**
 * Representación ilustrativa de la pantalla real del supervisor (/supervisor/access) con datos de ejemplo.
 * Se reproduce sola mientras está en pantalla: escaneo → verificación con foto → resultado.
 */
export default function AccessDemo() {
  const ref = useRef<HTMLElement>(null);
  const [index, setIndex] = useState(0);
  const [phase, setPhase] = useState<'scan' | 'result'>('scan');
  const [inside, setInside] = useState(1281);
  const [running, setRunning] = useState(false);
  useEffect(() => {
    const node = ref.current;
    if (!node || typeof IntersectionObserver === 'undefined') { setPhase('result'); return; }
    const observer = new IntersectionObserver(([entry]) => setRunning(entry.isIntersecting), { threshold: 0.35 });
    observer.observe(node);
    return () => observer.disconnect();
  }, []);
  useEffect(() => {
    if (!running) return;
    const reduced = typeof window.matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches;
    const timer = window.setTimeout(() => {
      if (phase === 'scan') {
        setPhase('result');
        const scan = scans[index];
        setInside(n => scan.result === 'ENTRY' ? n + 1 : scan.result === 'EXIT' ? n - 1 : n);
      } else { setPhase('scan'); setIndex(i => (i + 1) % scans.length); }
    }, phase === 'scan' ? (reduced ? 400 : 1500) : 2600);
    return () => window.clearTimeout(timer);
  }, [running, phase, index]);
  const scan = scans[index];
  return <section ref={ref} className="lx-access" aria-labelledby="access-demo-title">
    <div className="lx-access-inner">
      <div className="lx-access-copy" data-reveal>
        <span className="lx-eyebrow">EN LA PUERTA</span>
        <h2 id="access-demo-title">Entras en segundos.<br /><em>Tu entrada es solo tuya.</em></h2>
        <p>Muestras tu QR o tu manilla, el personal ve tu foto y confirma. Si la entrada no es de esa jornada, la puerta lo sabe al instante.</p>
        <ul>{points.map(([Icon, text]) => <li key={text}><Icon size={18} aria-hidden />{text}</li>)}</ul>
      </div>
      <div className={`lx-console is-${phase} is-${scan.result.toLowerCase()}`} aria-hidden="true">
        <header><b>Control de puerta</b><span>NEON PULSE · DÍA 2</span></header>
        <div className="lx-console-scan">
          <div className="lx-console-qr">{Array.from({ length: 81 }, (_, i) => <i key={i} className={((i * 7 + index * 3 + (i % 5)) % 3 && !(i % 11 === 0)) ? '' : 'on'} />)}</div>
          <i className="lx-console-line" />
          <span className="lx-console-label">{phase === 'scan' ? 'Leyendo QR…' : scan.code}</span>
        </div>
        <div className="lx-console-person" key={`p-${index}`}>
          <img src={scan.photo} alt="" />
          <div><strong>{scan.name}</strong><small>CI {scan.ci}</small><small>{scan.ticket} · {scan.code}</small></div>
          <em>{scan.result === 'EXIT' ? 'DENTRO' : scan.result === 'DENIED' ? 'SIN ACCESO' : 'FUERA'}</em>
        </div>
        <p className="lx-console-feedback" key={`f-${index}`}>{scan.result === 'DENIED' ? <ShieldAlert size={18} /> : scan.result === 'EXIT' ? <LogOut size={18} /> : <CheckCircle2 size={18} />}{scan.message}</p>
        <footer><span>Dentro ahora</span><b>{inside.toLocaleString('es-BO')}</b></footer>
      </div>
    </div>
  </section>;
}
