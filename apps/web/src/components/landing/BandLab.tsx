import { useEffect, useId, useRef, useState, type CSSProperties } from 'react';
import { canUseWebGL } from '../../three/support';
import { CheckCircle2, DoorOpen, Hand, ScanLine, ShieldAlert, Smartphone, Watch } from 'lucide-react';

const DAYS = ['Día 1', 'Día 2', 'Día 3', 'Pase completo'] as const;
const TODAY = 'Día 2';
const COLORS = [
  { name: 'Violeta', value: '#7c5cfc' },
  { name: 'Cian', value: '#22d3ee' },
  { name: 'Rosa', value: '#f472b6' },
  { name: 'Oro', value: '#f6c453' },
  { name: 'Verde', value: '#34d399' },
] as const;

type Format = 'band' | 'phone';
type Result = { ok: boolean; holder: string; day: string } | null;
type LabApi = { set: (d: { event: string; holder: string; day: string; color: string; code: string }) => void; format: (f: Format) => void; scan: (ok: boolean) => Promise<void> };

const codeFor = (text: string) => {
  let h = 7;
  for (const c of text) h = (h * 31 + c.charCodeAt(0)) >>> 0;
  return `V-${1000 + (h % 9000)}`;
};

/**
 * Laboratorio interactivo: la persona arma su manilla o su QR y la "pasa por la puerta".
 * Es una muestra local: no crea entradas, no llama a la API y no guarda nada.
 */
export default function BandLab({ events }: { events: string[] }) {
  const ids = useId();
  const canvas = useRef<HTMLCanvasElement>(null);
  const api = useRef<LabApi | null>(null);
  const options = events.length ? events.slice(0, 6) : ['Neon Pulse'];
  const [holder, setHolder] = useState('Ana Rojas');
  const [event, setEvent] = useState(options[0]);
  const [day, setDay] = useState<string>(TODAY);
  const [color, setColor] = useState<string>(COLORS[0].value);
  const [format, setFormat] = useState<Format>('band');
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState<Result>(null);
  const [inside, setInside] = useState(1281);
  const [failed, setFailed] = useState(() => !canUseWebGL());
  const name = holder.trim() || 'Tu nombre';
  const code = codeFor(`${name}|${event}|${day}`);

  // Si cambian los eventos publicados y el elegido ya no existe, vuelve al primero.
  useEffect(() => { if (!options.includes(event)) setEvent(options[0]); }, [options.join('|')]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    const node = canvas.current;
    if (!node || !canUseWebGL()) return;
    let disposed = false;
    let cleanup = () => undefined as void;
    void (async () => {
      try {
        const kit = await import('../../three/kit');
        if (!kit.webglAvailable()) { setFailed(true); return; }
        const [{ PropStage, dragSpin }, props, THREE] = await Promise.all([import('../../three/stage'), import('../../three/props'), import('three')]);
        await kit.fontsReady();
        if (disposed) return;
        const stage = new PropStage(node, kit.pickQuality());
        stage.camera.position.set(0, 0.5, 11);
        stage.camera.lookAt(0, 0, 0);
        const first = { event, holder: name, day, color, code };
        const band = props.makeWristband(first);
        band.group.scale.setScalar(1.7);
        band.group.rotation.x = 0.38;
        const phone = props.makePhone('ticket', { title: event, holder: name, color, day });
        phone.group.scale.setScalar(0.82);
        const spinRoot = new THREE.Group();
        const bandWrap = new THREE.Group(); bandWrap.add(band.group);
        const phoneWrap = new THREE.Group(); phoneWrap.add(phone.group);
        spinRoot.add(bandWrap, phoneWrap);
        const lift = new THREE.Group(); lift.add(spinRoot);
        stage.scene.add(lift);
        phoneWrap.scale.setScalar(0.001);

        // Arco del escáner: anillo horizontal que recorre la credencial de arriba a abajo.
        const ringMat = kit.glow('#22d3ee', 2.2);
        const ring = new THREE.Mesh(new THREE.TorusGeometry(2.35, 0.035, 16, 160), ringMat);
        ring.rotation.x = Math.PI / 2;
        const sheetMat = new THREE.MeshBasicMaterial({ color: '#22d3ee', transparent: true, opacity: 0, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide });
        const sheet = new THREE.Mesh(new THREE.CircleGeometry(2.33, 96), sheetMat);
        sheet.rotation.x = -Math.PI / 2;
        const scanner = new THREE.Group(); scanner.add(ring, sheet); scanner.visible = false;
        stage.scene.add(scanner);
        const flash = new THREE.PointLight('#22d3ee', 0, 18, 2); flash.position.set(0, 0.5, 4);
        stage.scene.add(flash);
        const pulseMat = kit.glow('#34d399', 1.6); pulseMat.transparent = true; pulseMat.opacity = 0;
        const pulse = new THREE.Mesh(new THREE.TorusGeometry(2.4, 0.02, 8, 160), pulseMat);
        stage.scene.add(pulse);

        const spin = dragSpin(node, spinRoot, { idle: 0.45, tilt: 0.3 });
        let fmt: Format = 'band';
        let scanT = -1, scanOk = true, finish: (() => void) | null = null;
        const ok = new THREE.Color('#34d399'), bad = new THREE.Color('#fb7185'), idle = new THREE.Color('#22d3ee');

        stage.onFrame((t, dt) => {
          spin.update(dt);
          // El teléfono se balancea mirando al frente: su pantalla es lo importante.
          phoneWrap.rotation.y = -spinRoot.rotation.y + Math.sin(spinRoot.rotation.y) * 0.55;
          bandWrap.scale.setScalar(Math.max(0.001, kit.damp(bandWrap.scale.x, fmt === 'band' ? 1 : 0.001, 9, dt)));
          phoneWrap.scale.setScalar(Math.max(0.001, kit.damp(phoneWrap.scale.x, fmt === 'phone' ? 1 : 0.001, 9, dt)));
          lift.position.y = Math.sin(t * 1.3) * 0.08;
          if (scanT >= 0) {
            scanT += dt;
            const sweep = kit.clamp01(scanT / 1.15);
            scanner.visible = true;
            scanner.position.y = 2.3 - kit.easeInOutCubic(sweep) * 4.6;
            scanner.scale.setScalar(0.85 + Math.sin(Math.min(1, scanT / 0.25) * Math.PI / 2) * 0.15);
            sheetMat.opacity = 0.16 * Math.sin(sweep * Math.PI);
            const decided = scanT > 1.15;
            const col = decided ? (scanOk ? ok : bad) : idle;
            ringMat.color.copy(col).multiplyScalar(2.2);
            sheetMat.color.copy(col);
            flash.color.copy(col);
            if (decided) {
              const k = kit.clamp01((scanT - 1.15) / 0.9);
              flash.intensity = 70 * (1 - k);
              pulse.position.y = 0;
              pulse.rotation.x = Math.PI / 2;
              pulse.scale.setScalar(1 + k * 1.6);
              pulseMat.color.copy(col).multiplyScalar(1.6);
              pulseMat.opacity = 1 - k;
              scanner.position.y = 0;
              if (!scanOk) spinRoot.position.x = Math.sin(k * Math.PI * 7) * 0.18 * (1 - k);
              else spinRoot.position.y = Math.sin(k * Math.PI) * 0.35;
            } else flash.intensity = 6;
            if (scanT > 2.15) {
              scanT = -1; scanner.visible = false; flash.intensity = 0; pulseMat.opacity = 0;
              spinRoot.position.set(0, 0, 0);
              finish?.(); finish = null;
            }
          }
        });

        api.current = {
          set: (d) => { band.update(d); phone.update('ticket', { title: d.event, holder: d.holder, color: d.color, day: d.day }); },
          format: (f) => { fmt = f; },
          scan: (pass) => new Promise<void>((resolve) => {
            if (kit.reducedMotion()) { resolve(); return; }
            scanOk = pass; scanT = 0; finish = resolve;
          }),
        };
        cleanup = () => { spin.dispose(); stage.dispose(); api.current = null; };
        if (disposed) cleanup();
      } catch (error) {
        console.error('No se pudo iniciar el laboratorio 3D', error);
        setFailed(true);
      }
    })();
    return () => { disposed = true; cleanup(); };
    // La escena se crea una sola vez; los cambios llegan por `api.set`.
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  // Redibuja las texturas con una pequeña espera mientras la persona escribe.
  useEffect(() => {
    const timer = window.setTimeout(() => api.current?.set({ event, holder: name, day, color, code }), 90);
    return () => window.clearTimeout(timer);
  }, [event, name, day, color, code]);
  useEffect(() => { api.current?.format(format); }, [format]);
  useEffect(() => { setResult(null); }, [event, name, day, format]);

  const pass = async () => {
    if (busy) return;
    const allowed = day === TODAY || day === 'Pase completo';
    setBusy(true); setResult(null);
    await (api.current?.scan(allowed) ?? new Promise<void>((r) => window.setTimeout(r, 700)));
    setResult({ ok: allowed, holder: name, day });
    if (allowed) setInside((n) => n + 1);
    setBusy(false);
  };

  return <section className={`lab${failed ? ' is-fallback' : ''}`} aria-labelledby={`${ids}-title`}>
    <div className="lab-copy">
      <span className="lx-eyebrow">PRUÉBALO</span>
      <h2 id={`${ids}-title`}>Arma tu manilla<br /><em>y pásala por la puerta.</em></h2>
      <p>Así se ve tu manilla. Cambia los datos y mira cómo responde la puerta de hoy.</p>
      <form className="lab-form" onSubmit={(e) => { e.preventDefault(); void pass(); }}>
        <label className="lab-field"><span>Titular</span><input value={holder} maxLength={24} autoComplete="off" onChange={(e) => setHolder(e.target.value)} /></label>
        <label className="lab-field"><span>Evento</span><select value={event} onChange={(e) => setEvent(e.target.value)}>{options.map((o) => <option key={o} value={o}>{o}</option>)}</select></label>
        <fieldset className="lab-field"><legend>Jornada</legend><div className="lab-pills">{DAYS.map((d) => <label key={d} className={d === day ? 'is-on' : ''}><input type="radio" name={`${ids}-day`} value={d} checked={d === day} onChange={() => setDay(d)} />{d}</label>)}</div></fieldset>
        <div className="lab-row">
          <fieldset className="lab-field"><legend>Color</legend><div className="lab-swatches">{COLORS.map((c) => <label key={c.value} title={c.name} className={c.value === color ? 'is-on' : ''} style={{ '--sw': c.value } as CSSProperties}><input type="radio" name={`${ids}-color`} value={c.value} checked={c.value === color} onChange={() => setColor(c.value)} aria-label={c.name} /></label>)}</div></fieldset>
          <fieldset className="lab-field"><legend>Formato</legend><div className="lab-pills">
            <label className={format === 'band' ? 'is-on' : ''}><input type="radio" name={`${ids}-fmt`} checked={format === 'band'} onChange={() => setFormat('band')} /><Watch size={15} aria-hidden /> Manilla</label>
            <label className={format === 'phone' ? 'is-on' : ''}><input type="radio" name={`${ids}-fmt`} checked={format === 'phone'} onChange={() => setFormat('phone')} /><Smartphone size={15} aria-hidden /> QR en el teléfono</label>
          </div></fieldset>
        </div>
        <button type="submit" className="lab-go" disabled={busy} data-magnetic><ScanLine size={18} aria-hidden /> {busy ? 'Validando…' : 'Pasar por la puerta'}</button>
        <small className="lab-note">Es una muestra: no crea entradas ni guarda datos.</small>
      </form>
    </div>
    <div className="lab-stage">
      <div className="lab-door"><DoorOpen size={16} aria-hidden /> Puerta principal · <b>Hoy: {TODAY}</b><span>Dentro: {inside.toLocaleString('es-BO')}</span></div>
      <canvas ref={canvas} className="lab-canvas" aria-label={`Vista 3D de la ${format === 'band' ? 'manilla' : 'entrada en el teléfono'} de ${name}`} role="img" />
      {failed && <div className="lab-fallback" style={{ '--sw': color } as CSSProperties}><b>{event}</b><span>{name}</span><small>{day} · {code}</small></div>}
      <div className={`lab-result${result ? (result.ok ? ' is-ok' : ' is-bad') : ''}`} aria-live="polite">
        {result && (result.ok
          ? <><CheckCircle2 aria-hidden /><div><b>Entrada registrada · {TODAY}</b><span>{result.holder} · {result.day === 'Pase completo' ? 'Pase completo' : result.day}</span></div></>
          : <><ShieldAlert aria-hidden /><div><b>Acceso denegado</b><span>La entrada no incluye esta jornada ({result.day}).</span></div></>)}
      </div>
      {!failed && <p className="lab-hint" aria-hidden><Hand size={14} /> Arrástrala para girarla</p>}
    </div>
  </section>;
}
