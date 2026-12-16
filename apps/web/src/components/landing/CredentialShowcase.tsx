import { useEffect, useLayoutEffect, useRef, useState, type CSSProperties } from 'react';
import gsap from 'gsap';
import { ScrollTrigger } from 'gsap/ScrollTrigger';
import { CheckCircle2, Hand } from 'lucide-react';
import type { PublicEvent } from '../../api/types';
import { scrollToY } from '../motion';
import { canUseWebGL } from '../../three/support';

gsap.registerPlugin(ScrollTrigger);

type Item = { id: string; name: string; title: string; facts: [string, string][]; note: string };

const dateFmt = (value: string) => new Intl.DateTimeFormat('es-BO', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'America/La_Paz' }).format(new Date(value));

function items(event?: PublicEvent): Item[] {
  const name = event?.name ?? 'Neon Pulse';
  return [
    { id: 'entrada', name: 'Entrada', title: `Entrada General · ${name}`, facts: [['Titular', 'Ana Rojas'], ['Jornada', 'Día 2'], ['Estado', 'Vigente']], note: 'Llega a la cuenta de su titular y se valida con su foto en la puerta.' },
    { id: 'manilla', name: 'Manilla', title: 'Manilla física', facts: [['Código', 'V-1042'], ['Evento', name], ['Estado', 'Activa']], note: 'Si la pierdes, te entregan otra y la anterior deja de funcionar al instante.' },
    { id: 'puntos', name: 'Puntos', title: 'Puntos del evento', facts: [['Saldo', '350 pts'], ['Uso', 'Solo en este evento'], ['Vencen', event?.points_expire_at ? dateFmt(event.points_expire_at) : 'Al cierre']], note: 'Recargas en efectivo y pagas sin efectivo en cada tienda. Lo que sobra, te lo devuelven.' },
    { id: 'qr', name: 'QR', title: 'Tu QR en el teléfono', facts: [['Formato', 'QR'], ['Datos en el código', 'Ninguno'], ['Validación', 'Con tu foto']], note: 'El código no guarda tu saldo ni tus datos personales: siempre está protegido.' },
  ];
}

/** Vitrina 3D: cada credencial del sistema gira al centro con el scroll y cuenta lo que guarda. */
export default function CredentialShowcase({ event }: { event?: PublicEvent }) {
  const section = useRef<HTMLElement>(null);
  const canvas = useRef<HTMLCanvasElement>(null);
  const ring = useRef<HTMLDivElement>(null);
  const progress = useRef(0);
  const spin = useRef(0);
  const [active, setActive] = useState(0);
  const [failed, setFailed] = useState(() => !canUseWebGL());
  const list = items(event);
  const eventName = event?.name;
  const count = list.length;

  useEffect(() => {
    const node = canvas.current;
    if (!node || !canUseWebGL()) return;
    let disposed = false;
    let cleanup = () => undefined as void;
    void (async () => {
      try {
        const kit = await import('../../three/kit');
        if (!kit.webglAvailable()) { setFailed(true); return; }
        const [{ PropStage }, props, THREE] = await Promise.all([import('../../three/stage'), import('../../three/props'), import('three')]);
        await kit.fontsReady();
        if (disposed) return;
        const stage = new PropStage(node, kit.pickQuality());
        const R = 4.6;
        // En pantallas anchas la pieza queda a la izquierda (la ficha va a la derecha); en vertical, centrada y más lejos.
        const placeCamera = () => {
          const aspect = stage.camera.aspect, off = aspect > 1.1 ? 1.15 : 0, dist = Math.max(11, 7 / aspect);
          stage.camera.position.set(off, 0.8, R + dist);
          stage.camera.lookAt(off, aspect > 1.1 ? 0.1 : -0.3, R - 0.6);
        };
        placeCamera();
        const carousel = new THREE.Group();
        stage.scene.add(carousel);
        const name = eventName ?? 'Neon Pulse';
        const objects = [
          (() => { const t = props.makeTicket({ event: name, holder: 'Ana Rojas', day: 'Día 2', colorA: '#7c5cfc', colorB: '#f472b6' }); t.group.scale.setScalar(0.82); return t.group; })(),
          (() => { const b = props.makeWristband({ event: name, holder: 'Ana Rojas', day: 'Día 2', color: '#7c5cfc' }); b.group.scale.setScalar(1.02); b.group.rotation.x = 0.5; return b.group; })(),
          (() => { const c = props.makeCoin(); c.group.scale.setScalar(0.95); return c.group; })(),
          (() => { const p = props.makePhone('ticket', { title: name, holder: 'Ana Rojas', color: '#7c5cfc' }); p.group.scale.setScalar(0.86); return p.group; })(),
        ];
        const step = (Math.PI * 2) / objects.length;
        const holders = objects.map((object, i) => {
          const holder = new THREE.Group();
          const spinner = new THREE.Group();
          spinner.add(object);
          holder.add(spinner);
          holder.position.set(Math.sin(i * step) * R, 0, Math.cos(i * step) * R);
          carousel.add(holder);
          return { holder, spinner };
        });
        // Piso brillante bajo la pieza activa
        const glowTex = kit.canvasTexture(256, 256, (ctx, w, h) => { const g = ctx.createRadialGradient(w / 2, h / 2, 0, w / 2, h / 2, w / 2); g.addColorStop(0, 'rgba(124,92,252,.9)'); g.addColorStop(0.5, 'rgba(34,211,238,.25)'); g.addColorStop(1, 'rgba(0,0,0,0)'); ctx.fillStyle = g; ctx.fillRect(0, 0, w, h); });
        const padMat = new THREE.MeshBasicMaterial({ map: glowTex, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false });
        const pad = new THREE.Mesh(new THREE.PlaneGeometry(5, 5), padMat);
        pad.rotation.x = -Math.PI / 2; pad.position.set(0, -2.1, R);
        stage.scene.add(pad);
        let smooth = progress.current * (objects.length - 1);
        stage.onFrame((t, dt) => {
          const raw = progress.current * (objects.length - 1);
          const base = Math.min(objects.length - 2, Math.floor(raw));
          // Se detiene en cada pieza y gira rápido entre una y otra.
          const target = base + kit.smoother(kit.clamp01((raw - base - 0.2) / 0.6));
          smooth = kit.damp(smooth, target, 5, dt);
          placeCamera();
          carousel.rotation.y = -smooth * step;
          holders.forEach(({ holder, spinner }, i) => {
            const d = Math.min(1, Math.abs(i - smooth));
            holder.scale.setScalar(1 - 0.38 * d);
            holder.position.y = Math.sin(t * 1.1 + i) * 0.12 + d * 0.3;
            holder.rotation.y = smooth * step; // de frente a la cámara
            const own = i === Math.round(smooth) ? spin.current : 0;
            spinner.rotation.y = (smooth - i) * 1.4 + Math.sin(t * 0.6 + i) * 0.25 + own;
          });
          padMat.opacity = 0.6 + Math.sin(t * 2) * 0.15;
        });
        cleanup = () => stage.dispose();
        if (disposed) cleanup();
      } catch (error) {
        console.error('No se pudo iniciar la vitrina 3D', error);
        setFailed(true);
      }
    })();
    return () => { disposed = true; cleanup(); };
  }, [eventName]);

  useLayoutEffect(() => {
    const el = section.current;
    if (!el) return;
    const trigger = ScrollTrigger.create({
      trigger: el, start: 'top top', end: 'bottom bottom', refreshPriority: -1,
      onUpdate: (self) => {
        progress.current = self.progress;
        setActive(Math.round(self.progress * (count - 1)));
        ring.current?.style.setProperty('--spin', `${self.progress * -220}deg`);
      },
    });
    return () => trigger.kill();
  }, [count]);

  // Arrastrar para girar la pieza activa.
  useEffect(() => {
    const el = canvas.current;
    if (!el) return;
    let start: number | null = null, base = 0;
    const down = (e: PointerEvent) => { start = e.clientX; base = spin.current; el.setPointerCapture?.(e.pointerId); };
    const move = (e: PointerEvent) => { if (start !== null) spin.current = base + (e.clientX - start) * 0.012; };
    const up = () => { start = null; gsap.to(spin, { current: 0, duration: 1.4, ease: 'elastic.out(1, 0.5)' }); };
    el.addEventListener('pointerdown', down); el.addEventListener('pointermove', move); el.addEventListener('pointerup', up); el.addEventListener('pointercancel', up);
    return () => { el.removeEventListener('pointerdown', down); el.removeEventListener('pointermove', move); el.removeEventListener('pointerup', up); el.removeEventListener('pointercancel', up); };
  }, []);

  const goTo = (i: number) => {
    const el = section.current;
    if (!el) return;
    const top = el.getBoundingClientRect().top + window.scrollY;
    scrollToY(top + (i / (count - 1)) * (el.offsetHeight - window.innerHeight), 1.4);
  };

  const item = list[active];
  return <section ref={section} className={`vit${failed ? ' is-fallback' : ''}`} style={{ '--vit-steps': count } as CSSProperties} aria-labelledby="vit-title">
    <div className="vit-stage">
      <header className="vit-head">
        <span className="lx-eyebrow">LO QUE LLEVAS A TU EVENTO</span>
        <h2 id="vit-title">Todo tu evento,<br /><em>en tus manos.</em></h2>
      </header>
      <div ref={ring} className="vit-ring" aria-hidden>
        <svg viewBox="0 0 1000 1000">
          <defs><path id="vit-circle" d="M 500,500 m -420,0 a 420,420 0 1,1 840,0 a 420,420 0 1,1 -840,0" /></defs>
          <circle cx="500" cy="500" r="470" />
          <text><textPath href="#vit-circle">ENTRA ✦ RECARGA ✦ COMPRA ✦ DISFRUTA ✦ ENTRA ✦ RECARGA ✦ COMPRA ✦ DISFRUTA ✦</textPath></text>
        </svg>
      </div>
      <canvas ref={canvas} className="vit-canvas" aria-hidden />
      <div className="vit-card" key={item.id} aria-live="polite">
        <h3>{item.title}</h3>
        <dl>{item.facts.map(([k, v]) => <div key={k}><dt>{k}</dt><dd>{v}</dd></div>)}</dl>
        <p><CheckCircle2 size={16} aria-hidden /> {item.note}</p>
      </div>
      <nav className="vit-tabs" aria-label="Credenciales">
        {list.map((it, i) => <button key={it.id} type="button" className={i === active ? 'is-active' : ''} aria-current={i === active ? 'true' : undefined} onClick={() => goTo(i)}>{it.name}</button>)}
      </nav>
      {!failed && <p className="vit-hint" aria-hidden><Hand size={14} /> Arrástralo para girarlo</p>}
    </div>
  </section>;
}
