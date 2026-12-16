import { useCallback, useEffect, useLayoutEffect, useRef, useState, useSyncExternalStore, type CSSProperties, type ReactNode } from 'react';
import { Link } from 'react-router-dom';
import gsap from 'gsap';
import { ScrollTrigger } from 'gsap/ScrollTrigger';
import {
  ArrowDown, ArrowRight, BadgeCheck, CalendarDays, CheckCircle2, Mail, MapPin, Pause, Play, ScanLine, Sparkles, Store, Wallet,
} from 'lucide-react';
import type { PublicEvent } from '../../api/types';
import type { PublicStats } from '../../api/queries';
import { publicImageUrl } from '../../api/media-url';
import { scrollToY } from '../motion';
import type { VenueWorld } from '../../three/venue';
import { canUseWebGL } from '../../three/support';

gsap.registerPlugin(ScrollTrigger);

type Spot = { anchor: string; label: string; text: string };
type Chapter = { id: string; nav: string; eyebrow: string; title: ReactNode; text: string; chips?: string[]; anchor?: string; spots?: Spot[] };

const CHAPTERS: Chapter[] = [
  { id: 'ciudad', nav: 'La ciudad', eyebrow: 'QPass · Tu pase a cada evento', title: <>Tu evento.<br />Una experiencia<br /><em>sin efectivo.</em></>, text: 'Compra tu entrada, entra con tu QR o tu manilla y paga todo con la billetera del evento. Desliza y recorre una noche por dentro.' },
  {
    id: 'boleteria', nav: 'Entradas', eyebrow: '01 · Entradas', title: <>Compra para ti<br />o para tu grupo</>, text: 'Eliges jornada o pase completo, pagas con el QR de tu banco y cada entrada llega a su titular.', chips: ['Por jornada', 'Pase completo', 'Para amigos'], anchor: 'boleteria',
    spots: [{ anchor: 'kiosk', label: 'Elige tus días', text: 'En los eventos de varios días compras solo la jornada que quieres o el pase completo.' }],
  },
  {
    id: 'puerta', nav: 'La puerta', eyebrow: '02 · Acceso', title: <>Tu QR abre<br />la puerta</>, text: 'Manilla física o QR en el teléfono. En la puerta verifican tu foto y entras en segundos.', chips: ['Foto del titular', 'Entrada y salida', 'Por jornada'], anchor: 'puerta',
    spots: [
      { anchor: 'turnstile', label: 'Entra y sal', text: 'Puedes salir y volver a entrar en la misma jornada. Nadie más puede usar tu entrada.' },
      { anchor: 'queue', label: 'Tu QR es seguro', text: 'El código no guarda tu saldo ni tus datos personales.' },
    ],
  },
  {
    id: 'recargas', nav: 'Recargas', eyebrow: '03 · Billetera', title: <>Recarga una vez,<br />paga en todo el evento</>, text: 'Recargas en efectivo en el punto de recargas y el saldo aparece al instante en tu billetera. Los puntos valen en todo el evento.', chips: ['Montos rápidos', 'Saldo al instante', 'Historial de recargas'], anchor: 'recargas',
    spots: [{ anchor: 'pos', label: 'Recarga con tu QR', text: 'Muestras tu QR, eliges el monto y pagas en efectivo: el saldo aparece en tu teléfono.' }],
  },
  {
    id: 'tiendas', nav: 'Tiendas', eyebrow: '04 · Sin efectivo', title: <>Compra sin sacar<br />la billetera</>, text: 'Barras, comida y café cobran con tu QR. Sin cambio, sin efectivo y con el detalle de cada compra en tu historial.', chips: ['Cobro con QR', 'Sin efectivo', 'Detalle al instante'], anchor: 'tiendas',
    spots: [
      { anchor: 'stock', label: 'Siempre al día', text: 'Si un producto se agota, la tienda lo ve al instante: nunca te cobran algo que no hay.' },
      { anchor: 'helper', label: 'Barras y comida', text: 'Todas las tiendas del evento aceptan tu billetera.' },
    ],
  },
  {
    id: 'escenario', nav: 'Tu noche', eyebrow: '05 · En vivo', title: <>Tu noche,<br />en tu teléfono</>, text: 'Tu entrada, tu saldo y tus compras siempre a mano. Si te sobran puntos, pides la devolución al salir.', chips: ['Saldo en tu teléfono', 'Varias jornadas', 'Devolución del saldo'], anchor: 'escenario',
    spots: [
      { anchor: 'crowd', label: 'A tu ritmo', text: 'Entra, sal y vuelve a entrar en la misma jornada: tu historial lo registra.' },
      { anchor: 'days', label: 'Varias jornadas', text: 'En un festival de varios días entras solo las jornadas que incluye tu entrada.' },
    ],
  },
];

const N = CHAPTERS.length;
const fmt = (value: string, options: Intl.DateTimeFormatOptions) => new Intl.DateTimeFormat('es-BO', { ...options, timeZone: 'America/La_Paz' }).format(new Date(value));
const num = (value: number) => Math.round(value).toLocaleString('es-BO');

/** Cuenta hasta un valor cuando la tarjeta se muestra. */
function Count({ to, from = 0, duration = 1.2 }: { to: number; from?: number; duration?: number }) {
  const ref = useRef<HTMLSpanElement>(null);
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const state = { v: from };
    const tween = gsap.to(state, { v: to, duration, ease: 'power2.out', delay: 0.35, onUpdate: () => { el.textContent = num(state.v); } });
    return () => { tween.kill(); };
  }, [to, from, duration]);
  return <span ref={ref}>{num(from)}</span>;
}

/** Contador de personas dentro: lo alimenta la fila animada de la puerta 3D sin volver a dibujar toda la portada. */
const insideStore = { value: 1281, listeners: new Set<() => void>() };
const bumpInside = () => { insideStore.value += 1; insideStore.listeners.forEach((listener) => listener()); };
const subscribeInside = (listener: () => void) => { insideStore.listeners.add(listener); return () => { insideStore.listeners.delete(listener); }; };
function Inside() { return <>{num(useSyncExternalStore(subscribeInside, () => insideStore.value, () => insideStore.value))}</>; }

type Props = { next?: PublicEvent; stats?: PublicStats; dataReady: boolean };

export default function VenueTour({ next, stats, dataReady }: Props) {
  const section = useRef<HTMLElement>(null);
  const canvas = useRef<HTMLCanvasElement>(null);
  const stage = useRef<HTMLDivElement>(null);
  const card = useRef<HTMLElement>(null);
  const wire = useRef<SVGPathElement>(null);
  const pin = useRef<HTMLSpanElement>(null);
  const spotRefs = useRef<(HTMLButtonElement | null)[]>([]);
  const navFills = useRef<(HTMLElement | null)[]>([]);
  const world = useRef<VenueWorld | null>(null);
  const progress = useRef(0);
  const [chapter, setChapter] = useState(0);
  const [ready, setReady] = useState(false);
  const [failed, setFailed] = useState(() => !canUseWebGL());
  const [playing, setPlaying] = useState(false);
  const [openSpot, setOpenSpot] = useState<number | null>(null);
  const [worldVersion, setWorldVersion] = useState(0);
  const eventName = useRef<string | undefined>(undefined);
  eventName.current = next?.name;

  // Crear la escena 3D (carga diferida: Three.js solo se descarga en la portada).
  useEffect(() => {
    const node = canvas.current;
    if (!node || !dataReady || !canUseWebGL()) return;
    let cancelled = false;
    let instance: VenueWorld | null = null;
    void (async () => {
      try {
        const kit = await import('../../three/kit');
        if (!kit.webglAvailable()) { setFailed(true); return; }
        const { VenueWorld } = await import('../../three/venue');
        if (cancelled) return;
        instance = new VenueWorld(node, { quality: kit.pickQuality(), eventName: eventName.current, onEntry: bumpInside });
        await instance.init();
        if (cancelled) { instance.dispose(); return; }
        instance.setProgress(progress.current);
        if (kit.reducedMotion()) instance.skipIntro();
        world.current = instance;
        if (import.meta.env.DEV) (window as unknown as { __venue: VenueWorld }).__venue = instance;
        setWorldVersion((v) => v + 1);
        setReady(true);
        instance.start();
      } catch (error) {
        console.error('No se pudo iniciar el recorrido 3D', error);
        instance?.dispose();
        if (!cancelled) setFailed(true);
      }
    })();
    return () => { cancelled = true; world.current = null; instance?.dispose(); };
  }, [dataReady]);

  // Avance por scroll → cámara, capítulo activo y barras del menú.
  useLayoutEffect(() => {
    const el = section.current;
    if (!el) return;
    const trigger = ScrollTrigger.create({
      trigger: el, start: 'top top', end: 'bottom bottom',
      onUpdate: (self) => {
        progress.current = self.progress;
        world.current?.setProgress(self.progress);
        const s = self.progress * (N - 1);
        setChapter(Math.min(N - 1, Math.round(s)));
        navFills.current.forEach((fill, i) => fill?.style.setProperty('--fill', String(Math.min(1, Math.max(0, s - i + 1)))));
      },
    });
    return () => trigger.kill();
  }, []);

  // Solo se dibuja mientras el recorrido está en pantalla.
  useEffect(() => {
    const el = section.current;
    if (!el || !ready || typeof IntersectionObserver === 'undefined') return;
    const observer = new IntersectionObserver(([entry]) => world.current?.setActive(entry.isIntersecting), { rootMargin: '80px' });
    observer.observe(el);
    const resize = () => world.current?.resize();
    window.addEventListener('resize', resize);
    return () => { observer.disconnect(); window.removeEventListener('resize', resize); };
  }, [ready]);

  // Pines anclados a la escena y línea que los une con la tarjeta del sistema.
  useEffect(() => {
    const w = world.current;
    const current = CHAPTERS[chapter];
    setOpenSpot(null);
    if (!w || !current.anchor) return;
    const offs: (() => void)[] = [];
    let cardBox = card.current?.getBoundingClientRect();
    const stageBox = () => stage.current?.getBoundingClientRect();
    let base = stageBox();
    const measure = () => { cardBox = card.current?.getBoundingClientRect(); base = stageBox(); };
    const timer = window.setTimeout(measure, 650);
    window.addEventListener('resize', measure);
    offs.push(w.track(current.anchor, (x, y, visible) => {
      const p = pin.current;
      if (p) { p.style.transform = `translate3d(${x}px, ${y}px, 0)`; p.classList.toggle('is-off', !visible); }
      const path = wire.current;
      if (!path) return;
      if (!visible || !cardBox || !base || innerWidth < 900) { path.setAttribute('d', ''); return; }
      const cx = cardBox.left - base.left, cy = cardBox.top - base.top + 46;
      const mx = (x + cx) / 2;
      path.setAttribute('d', `M ${x} ${y} C ${mx} ${y}, ${mx} ${cy}, ${cx} ${cy}`);
    }));
    current.spots?.forEach((spot, i) => {
      offs.push(w.track(spot.anchor, (x, y, visible) => {
        const el = spotRefs.current[i];
        if (el) { el.style.transform = `translate3d(${x}px, ${y}px, 0)`; el.classList.toggle('is-off', !visible); }
      }));
    });
    return () => { offs.forEach((off) => off()); window.clearTimeout(timer); window.removeEventListener('resize', measure); };
  }, [chapter, worldVersion]);

  const goTo = useCallback((index: number) => {
    const el = section.current;
    if (!el) return;
    const top = el.getBoundingClientRect().top + window.scrollY;
    const span = el.offsetHeight - window.innerHeight;
    scrollToY(top + (Math.max(0, Math.min(N - 1, index)) / (N - 1)) * span, 2.2);
  }, []);

  // Recorrido automático: avanza solo y se detiene si la persona toma el control.
  useEffect(() => {
    if (!playing) return;
    if (chapter >= N - 1) { setPlaying(false); return; }
    const timer = window.setTimeout(() => goTo(chapter + 1), chapter === 0 ? 900 : 5200);
    const stop = () => setPlaying(false);
    window.addEventListener('wheel', stop, { passive: true });
    window.addEventListener('touchstart', stop, { passive: true });
    window.addEventListener('keydown', stop);
    return () => { window.clearTimeout(timer); window.removeEventListener('wheel', stop); window.removeEventListener('touchstart', stop); window.removeEventListener('keydown', stop); };
  }, [playing, chapter, goTo]);

  // Arrastrar para mirar alrededor; el puntero mueve levemente la cámara.
  useEffect(() => {
    const el = stage.current;
    if (!el || !ready) return;
    let drag: { x: number; y: number; id: number } | null = null;
    const down = (e: PointerEvent) => {
      if ((e.target as HTMLElement).closest('a, button, .tour-card, .tour-copy, .tour-nav')) return;
      drag = { x: e.clientX, y: e.clientY, id: e.pointerId };
      el.classList.add('is-dragging');
    };
    const move = (e: PointerEvent) => {
      if (drag && e.pointerId === drag.id) {
        const yaw = (e.clientX - drag.x) * 0.0032;
        const pitch = e.pointerType === 'mouse' ? (e.clientY - drag.y) * 0.0024 : 0;
        world.current?.look(Math.max(-1.1, Math.min(1.1, yaw)), Math.max(-0.45, Math.min(0.45, pitch)));
      } else if (e.pointerType === 'mouse') {
        world.current?.pointer(e.clientX / innerWidth * 2 - 1, -(e.clientY / innerHeight * 2 - 1));
      }
    };
    const up = () => { if (!drag) return; drag = null; el.classList.remove('is-dragging'); world.current?.look(0, 0); };
    el.addEventListener('pointerdown', down);
    window.addEventListener('pointermove', move);
    window.addEventListener('pointerup', up);
    window.addEventListener('pointercancel', up);
    return () => { el.removeEventListener('pointerdown', down); window.removeEventListener('pointermove', move); window.removeEventListener('pointerup', up); window.removeEventListener('pointercancel', up); };
  }, [ready]);

  const current = CHAPTERS[chapter];
  const banner = next?.media_assets_events_banner_asset_idTomedia_assets?.url;

  return <section ref={section} className={`tour${failed ? ' is-fallback' : ''}`} style={{ '--tour-steps': N } as CSSProperties} aria-label="Recorrido por un evento con QPass">
    <div ref={stage} className="tour-stage" data-chapter={current.id}>
      <canvas ref={canvas} className="tour-canvas" aria-hidden />
      {failed && <img className="tour-poster" src="/assets/landing/crowd.jpg" alt="" />}
      <div className="tour-shade" aria-hidden />
      <svg className="tour-wire" aria-hidden><path ref={wire} /></svg>

      {current.anchor && !failed && <span ref={pin} className="tour-pin" aria-hidden><i /><i /></span>}
      {!failed && current.spots?.map((spot, i) => <button key={`${current.id}-${spot.anchor}`} ref={(el) => { spotRefs.current[i] = el; }} type="button" className={`tour-spot${openSpot === i ? ' is-open' : ''}`} onClick={() => setOpenSpot(openSpot === i ? null : i)} aria-expanded={openSpot === i}>
        <i aria-hidden /><span>{spot.label}</span>
        {openSpot === i && <p role="status">{spot.text}</p>}
      </button>)}

      <div className="tour-copy" key={`copy-${current.id}`}>
        <span className="tour-eyebrow">{chapter === 0 ? <><Sparkles size={14} aria-hidden /> {current.eyebrow}</> : current.eyebrow}</span>
        {chapter === 0 ? <h1>{current.title}</h1> : <h2>{current.title}</h2>}
        <p>{current.text}</p>
        {current.chips && <ul className="tour-chips">{current.chips.map((chip) => <li key={chip}>{chip}</li>)}</ul>}
        {chapter === 0 && <div className="tour-actions">
          <Link className="button btn-lg" to="/eventos">Explorar eventos <ArrowRight size={18} aria-hidden /></Link>
          <button type="button" className="tour-ghost" onClick={() => goTo(1)}>Recorrer el evento <ArrowDown size={16} aria-hidden /></button>
        </div>}
        {chapter === N - 1 && <div className="tour-actions">
          <Link className="button btn-lg" to="/register">Crear mi cuenta <ArrowRight size={18} aria-hidden /></Link>
          <Link className="tour-ghost" to="/eventos">Ver eventos</Link>
        </div>}
      </div>

      <aside ref={card} className="tour-card" key={`card-${current.id}`} aria-live="polite">
        <SystemCard id={current.id} next={next} banner={banner} stats={stats} />
      </aside>

      <div className="tour-nav">
        <button type="button" className="tour-play" onClick={() => { if (!playing && chapter >= N - 1) goTo(0); setPlaying(!playing); }} aria-label={playing ? 'Pausar el recorrido automático' : 'Recorrido automático'} aria-pressed={playing}>
          {playing ? <Pause size={16} aria-hidden /> : <Play size={16} aria-hidden />}
        </button>
        <ol aria-label="Partes del recorrido">
          {CHAPTERS.map((c, i) => <li key={c.id}>
            <button type="button" className={i === chapter ? 'is-active' : ''} aria-current={i === chapter ? 'step' : undefined} onClick={() => { setPlaying(false); goTo(i); }}>
              <span>{c.nav}</span><i ref={(el) => { navFills.current[i] = el; }} style={{ '--fill': i === 0 ? 1 : 0 } as CSSProperties} />
            </button>
          </li>)}
        </ol>
      </div>
      {!failed && <p className="tour-hint" aria-hidden>Arrastra para mirar · toca los puntos para explorar</p>}
      <button type="button" className="tour-skip" onClick={() => { const el = section.current; if (el) scrollToY(el.getBoundingClientRect().top + window.scrollY + el.offsetHeight, 1.4); }}>Saltar recorrido <ArrowDown size={14} aria-hidden /></button>

      <div className={`tour-loader${ready || failed ? ' is-done' : ''}`} aria-hidden={ready || failed}>
        <span className="tour-loader-logo">Q</span>
        <b>Encendiendo el escenario</b>
        <i><em /></i>
      </div>
    </div>
  </section>;
}

/** Tarjeta "holográfica" con la pantalla del sistema que corresponde a cada lugar. Datos de ejemplo, salvo las cifras de la plataforma. */
function SystemCard({ id, next, banner, stats }: { id: string; next?: PublicEvent; banner?: string; stats?: PublicStats }) {
  const eventName = next?.name ?? 'Neon Pulse';
  switch (id) {
    case 'ciudad':
      return next ? <Link className="tc tc-event" to={`/events/${next.id}`}>
        {banner && <img src={publicImageUrl(banner, 640)} alt="" />}
        <div>
          <small>{next.status === 'ACTIVO' ? <><i className="tc-live" /> EN CURSO</> : 'PRÓXIMO EVENTO'}</small>
          <strong>{next.name}</strong>
          <span><CalendarDays size={14} aria-hidden />{fmt(next.start_at, { day: 'numeric', month: 'long' })}</span>
          <span><MapPin size={14} aria-hidden />{next.venue_name || next.location || 'Bolivia'}</span>
        </div>
        <ArrowRight className="tc-go" size={18} aria-hidden />
      </Link> : <div className="tc"><small>QPASS</small><strong>Tu próximo evento</strong><span>Muy pronto en la agenda.</span></div>;
    case 'boleteria':
      return <div className="tc">
        <header><small>COMPRA APROBADA</small><BadgeCheck className="ok" size={20} aria-hidden /></header>
        <strong>{eventName}</strong>
        <div className="tc-row"><span>General · Día 2</span><b>× 2</b></div>
        <ul className="tc-people">
          <li><img src="/assets/landing/face-ana.jpg" alt="" /><span>Ana Rojas</span><Mail size={14} aria-hidden /></li>
          <li><img src="/assets/landing/face-carla.jpg" alt="" /><span>Carla Méndez</span><Mail size={14} aria-hidden /></li>
        </ul>
        <p className="tc-note">Cada entrada llegó a la cuenta de su titular.</p>
      </div>;
    case 'puerta':
      return <div className="tc tc-door">
        <header><small>PUERTA PRINCIPAL · DÍA 2</small><ScanLine size={18} aria-hidden /></header>
        <div className="tc-person"><img src="/assets/landing/face-ana.jpg" alt="" /><div><strong>Ana Rojas</strong><span>CI 7845120 LP · Full Pass</span></div></div>
        <div className="tc-result"><CheckCircle2 size={18} aria-hidden /> Entrada registrada</div>
        <div className="tc-row tc-big"><span>Dentro ahora</span><b><Inside /></b></div>
      </div>;
    case 'recargas':
      return <div className="tc">
        <header><small>BILLETERA · {eventName.toUpperCase()}</small><Wallet size={18} aria-hidden /></header>
        <div className="tc-balance"><Count from={150} to={350} /><em>pts</em></div>
        <div className="tc-row up"><span>Recarga en efectivo</span><b>+ 200</b></div>
        <div className="tc-row"><span>Cerveza artesanal</span><b>− 25</b></div>
        <p className="tc-note">Los puntos vencen cuando termina el evento.</p>
      </div>;
    case 'tiendas':
      return <div className="tc">
        <header><small>FOOD TRUCK NORTE · TU COMPRA</small><Store size={18} aria-hidden /></header>
        <div className="tc-row"><span>Hamburguesa clásica</span><b>45 pts</b></div>
        <div className="tc-row"><span>Limonada natural</span><b>18 pts</b></div>
        <div className="tc-row tc-sum"><span>Total</span><b>63 pts</b></div>
        <div className="tc-result"><CheckCircle2 size={18} aria-hidden /> Pago confirmado · saldo <Count from={350} to={287} duration={0.8} /> pts</div>
      </div>;
    default:
      return <div className="tc">
        <header><small>MI NOCHE · {eventName.toUpperCase()}</small><i className="tc-live" /></header>
        <div className="tc-grid">
          <div><small>Dentro desde</small><b>21:14</b></div>
          <div><small>Saldo</small><b><Count from={350} to={287} /> pts</b></div>
          <div><small>Compras</small><b>3</b></div>
        </div>
        <div className="tc-bars" aria-hidden>{Array.from({ length: 14 }, (_, i) => <i key={i} style={{ '--h': `${30 + ((i * 37) % 64)}%`, '--d': `${i * 0.06}s` } as CSSProperties} />)}</div>
        <p className="tc-note">{stats?.entries ? <>Ya van <b><Inside /></b> personas dentro esta noche.</> : 'Tu entrada y tu saldo, siempre a mano.'}</p>
      </div>;
  }
}
