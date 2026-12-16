import { useMemo, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  ArrowRight, CalendarDays, CalendarRange, CheckCircle2, DoorOpen, Fingerprint, HandCoins, LifeBuoy, LockKeyhole, QrCode,
  ShieldCheck, ShoppingBag, Ticket, WalletCards,
} from 'lucide-react';
import { useMarketingMotion, useSmoothScroll, useTilt } from '../components/motion';
import PublicNav from '../components/PublicNav';
import EventCard from '../components/EventCard';
import AccessDemo from '../components/landing/AccessDemo';
import VenueTour from '../components/landing/VenueTour';
import CredentialShowcase from '../components/landing/CredentialShowcase';
import BandLab from '../components/landing/BandLab';
import { usePublicEvents, usePublicStats } from '../api/queries';
import { publicImageUrl } from '../api/media-url';
import { Skeleton } from '../components/ui';
import { useLandingMotion } from './landing-motion';
import '../landing.css';
import '../landing3d.css';

const platform = [
  { icon: CalendarRange, tag: 'ELIGE', title: 'Uno o varios días', copy: 'Mira la agenda, las jornadas y los precios. En los festivales compras un día o el pase completo.', wide: true },
  { icon: Ticket, tag: 'COMPRA', title: 'Paga desde tu banco', copy: 'Reservas, pagas con el QR de tu banco y subes el comprobante. También puedes comprar para tus amigos.' },
  { icon: QrCode, tag: 'ENTRA', title: 'QR o manilla', copy: 'Tu entrada vive en «Mis entradas». En la puerta verifican tu foto y listo.' },
  { icon: WalletCards, tag: 'RECARGA', title: 'Billetera del evento', copy: 'Recargas en efectivo una vez y el saldo aparece al instante en tu teléfono.' },
  { icon: ShoppingBag, tag: 'DISFRUTA', title: 'Paga sin efectivo', copy: 'Barras, comida y café cobran con tu QR. Cada compra queda en tu historial.' },
  { icon: HandCoins, tag: 'AL SALIR', title: 'Lo que sobra, vuelve', copy: 'Si te quedan puntos, pides la devolución en efectivo. Ves en todo momento hasta cuándo valen.', wide: true },
];

const trust = [
  [Fingerprint, 'Tu entrada es solo tuya', 'Tu foto aparece en la puerta, en cada recarga y en cada compra.'],
  [LockKeyhole, 'Pagos revisados uno a uno', 'Tu entrada se activa cuando confirmamos tu pago; si algo falla, te decimos por qué.'],
  [ShieldCheck, 'Tu saldo, protegido', 'Si pierdes la manilla te entregan otra y tu saldo sigue intacto.'],
  [LifeBuoy, 'Ayuda cuando la necesitas', 'Escríbenos desde tu cuenta y sigue tu caso hasta resolverlo.'],
] as const;

const roles = [
  { icon: CalendarDays, title: 'Antes del evento', copy: 'Elige tu evento, compra tus entradas y tenlas listas en tu teléfono.', points: ['Entradas por día o pase completo', 'Compra para tus amigos', 'Pago con QR bancario', 'Todo en «Mis entradas»'] },
  { icon: DoorOpen, title: 'En la puerta', copy: 'Muestra tu QR o tu manilla: verifican tu foto y entras en segundos.', points: ['QR en el teléfono o manilla', 'Verificación con tu foto', 'Solo tus jornadas', 'Sales y vuelves a entrar'] },
  { icon: WalletCards, title: 'Recargas', copy: 'Carga saldo en efectivo una sola vez y úsalo en todo el evento.', points: ['Montos rápidos', 'Saldo al instante', 'Historial de recargas', 'Válido en todas las tiendas'] },
  { icon: ShoppingBag, title: 'Dentro del evento', copy: 'Pide en cualquier barra o puesto de comida y paga con tu QR.', points: ['Sin efectivo ni cambio', 'Detalle de cada compra', 'Saldo siempre visible', 'Filas más rápidas'] },
  { icon: HandCoins, title: 'Al terminar', copy: 'Si te sobran puntos, pides tu devolución y la noche cierra en orden.', points: ['Devolución del saldo', 'Fecha de vencimiento clara', 'Historial completo', 'Soporte desde tu cuenta'] },
] as const;

const gallery = ['/assets/landing/hands.jpg', '/assets/landing/festival.jpg', '/assets/landing/dj.jpg', '/assets/landing/lights.jpg', '/assets/landing/confetti.jpg', '/assets/landing/bar.jpg', '/assets/landing/stage.jpg', '/assets/landing/crowd.jpg'];

export default function Landing() {
  const root = useRef<HTMLDivElement>(null);
  const { data: all, isLoading } = usePublicEvents();
  const { data: stats } = usePublicStats();
  // La portada destaca solo eventos a la venta; los cancelados no se promocionan.
  const events = useMemo(() => all?.filter(event => event.status !== 'CANCELADO') ?? [], [all]);
  const next = events[0];
  const [role, setRole] = useState(0);
  useLandingMotion(root, events.length);
  useSmoothScroll();
  useMarketingMotion(root, [events.length, !!stats]);
  useTilt(root);
  const marquee = [...new Set([...events.map(e => e.name), ...(stats?.past ?? []).map(e => e.name)])];
  const words = marquee.length ? marquee : ['Neon Pulse', 'Oktober Fest', 'Countdown', 'Andes Sound'];
  const cities = [...new Set([...events.map(e => e.location), ...(stats?.past ?? []).map(e => e.location)].filter(Boolean))] as string[];
  const ActiveRole = roles[role].icon;
  // Fotos de relleno de la galería que no repiten el afiche de un evento ya mostrado.
  const usedBanners = new Set((stats?.past ?? []).map(e => e.media_assets_events_banner_asset_idTomedia_assets?.url));
  const fillers = gallery.filter(src => !usedBanners.has(src));

  return <div ref={root} className="landing lx">
    <div className="lx-progress" aria-hidden><i /></div>
    <PublicNav />
    <main>
      <VenueTour next={next} stats={stats} dataReady={!isLoading} />

      {/* ---------- Cinta animada ---------- */}
      <section className="lx-marquee" aria-label="Eventos de la plataforma">
        <div className="lx-marquee-row"><div className="lx-marquee-track">{[0, 1].map(k => <span key={k} aria-hidden={k === 1}>{words.map(w => <b key={w}>{w}<i>✦</i></b>)}</span>)}</div></div>
        <div className="lx-marquee-row is-reverse"><div className="lx-marquee-track">{[0, 1].map(k => <span key={k} aria-hidden>{['Entradas', 'Acceso QR', 'Manillas', 'Billetera', 'Recargas', 'Barras y comida', 'Sin efectivo', ...cities].map(w => <b key={w}>{w}<i>●</i></b>)}</span>)}</div></div>
      </section>

      {/* ---------- Cifras reales ---------- */}
      <section className="lx-stats" aria-label="La plataforma en números">
        {([
          [stats?.events, 'eventos realizados', CalendarDays],
          [stats?.tickets, 'entradas vendidas', Ticket],
          [stats?.entries, 'ingresos en puerta', DoorOpen],
          [stats?.sales, 'compras sin efectivo', ShoppingBag],
        ] as const).map(([value, label, Icon]) => <article key={label} data-reveal><Icon aria-hidden /><b data-count={value ?? 0}>{value ?? '—'}</b><span>{label}</span></article>)}
      </section>

      {/* ---------- Eventos (scroll horizontal) ---------- */}
      <section className="lx-events" aria-labelledby="lx-events-title">
        <div className="lx-events-pin">
          <div className="lx-section-head">
            <div><span className="lx-eyebrow">PRÓXIMAMENTE</span><h2 id="lx-events-title">Eventos que ya<br />están llamando.</h2></div>
            <Link className="lx-link" to="/eventos">Ver toda la agenda <ArrowRight size={18} aria-hidden /></Link>
          </div>
          <div className="lx-events-track">
            {isLoading ? [0, 1, 2].map(i => <Skeleton key={i} height={480} />) : events.length ? events.map(event => <div className="lx-event-slot" key={event.id}><EventCard event={event} /></div>) : <p className="lx-empty">Los próximos eventos aparecerán aquí en cuanto sean publicados.</p>}
            <Link to="/eventos" className="lx-event-more"><span>Ver todos<br />los eventos</span><ArrowRight size={28} aria-hidden /></Link>
          </div>
        </div>
      </section>

      <CredentialShowcase event={next} />

      {/* ---------- Plataforma ---------- */}
      <section className="lx-platform" aria-labelledby="lx-platform-title">
        <div className="lx-section-head" data-reveal><div><span className="lx-eyebrow">CÓMO FUNCIONA</span><h2 id="lx-platform-title">Del clic a la pista,<br />sin complicaciones.</h2></div><p>Compras en línea, entras con tu QR o tu manilla y pagas todo con la billetera del evento.</p></div>
        <div className="lx-bento" data-stagger>
          {platform.map(({ icon: Icon, title, copy, tag, wide }) => <article key={title} className={`lx-bento-card${wide ? ' wide' : ''}`} data-tilt><span className="lx-bento-icon"><Icon aria-hidden /></span><small>{tag}</small><h3>{title}</h3><p>{copy}</p></article>)}
        </div>
      </section>

      {/* ---------- Imagen que se expande ---------- */}
      <section className="lx-expansion">
        <div className="lx-expansion-frame"><img src="/assets/landing/stage.jpg" alt="Escenario iluminado durante un festival" loading="lazy" /></div>
        <div className="lx-expansion-copy"><span className="lx-eyebrow">QPASS / EXPERIENCIA</span><h2>El evento empieza<br /><em>antes de la puerta.</em></h2></div>
      </section>

      <BandLab events={events.map(e => e.name)} />

      <AccessDemo />

      {/* ---------- Galería con parallax por columnas ---------- */}
      <section className="lx-gallery" aria-labelledby="lx-gallery-title">
        <div className="lx-gallery-head" data-reveal><span className="lx-eyebrow">MOMENTOS</span><h2 id="lx-gallery-title">Noches que ya<br />vivimos juntos.</h2>{!!stats?.past.length && <p>{stats.past.slice(0, 3).map(e => e.name).join(' · ')}</p>}</div>
        <div className="lx-gallery-cols">
          {[0, 1, 2].map(col => <div className="lx-gallery-col" data-speed={[-18, 14, -8][col]} key={col}>
            {[0, 1, 2].map(row => {
              const past = stats?.past[Math.floor((col * 3 + row) / 2) % Math.max(1, stats?.past.length ?? 1)]; // una celda de por medio, sin repetir eventos
              const src = (col + row) % 2 === 0 && past?.media_assets_events_banner_asset_idTomedia_assets?.url ? publicImageUrl(past.media_assets_events_banner_asset_idTomedia_assets.url, 700) : fillers[(col * 3 + row) % fillers.length];
              return <figure key={row}><img src={src} alt="" loading="lazy" />{(col + row) % 2 === 0 && past && <figcaption>{past.name}</figcaption>}</figure>;
            })}
          </div>)}
        </div>
      </section>

      {/* ---------- Seguridad ---------- */}
      <section className="lx-trust" aria-labelledby="lx-trust-title">
        <div className="lx-trust-copy" data-reveal><span className="lx-eyebrow">TRANQUILIDAD</span><h2 id="lx-trust-title">Tu entrada y tu saldo,<br /><em>siempre seguros.</em></h2><p>Cada pago, recarga y compra queda registrado a tu nombre. Tú solo te preocupas por disfrutar.</p></div>
        <ul className="lx-trust-list" data-stagger>{trust.map(([Icon, title, copy]) => <li key={title}><Icon aria-hidden /><div><b>{title}</b><p>{copy}</p></div></li>)}</ul>
      </section>

      {/* ---------- Roles interactivos ---------- */}
      <section className="lx-roles" aria-labelledby="lx-roles-title">
        <div className="lx-section-head" data-reveal><div><span className="lx-eyebrow">TU NOCHE, PASO A PASO</span><h2 id="lx-roles-title">Así vives un evento<br />con QPass.</h2></div><p>Desde que compras tu entrada hasta que vuelves a casa.</p></div>
        <div className="lx-roles-body" data-reveal>
          <div className="lx-role-tabs" role="tablist" aria-label="Momentos del evento">{roles.map((r, i) => { const I = r.icon; return <button key={r.title} type="button" role="tab" aria-selected={role === i} className={role === i ? 'active' : ''} onClick={() => setRole(i)} onMouseEnter={() => setRole(i)}><I aria-hidden /><span>{r.title}</span><ArrowRight size={16} aria-hidden /></button>; })}</div>
          <div className="lx-role-panel" role="tabpanel" key={role}>
            <span className="lx-role-icon"><ActiveRole aria-hidden /></span>
            <h3>{roles[role].title}</h3>
            <p>{roles[role].copy}</p>
            <ul>{roles[role].points.map(point => <li key={point}><CheckCircle2 size={17} aria-hidden />{point}</li>)}</ul>
          </div>
        </div>
      </section>

      {/* ---------- Cierre ---------- */}
      <section className="lx-cta">
        <div className="lx-cta-rings" aria-hidden><i /><i /><i /></div>
        <span className="lx-eyebrow">LA SIGUIENTE HISTORIA PUEDE SER TUYA</span>
        <h2 data-reveal>Tu próxima <em>experiencia</em><br />empieza aquí.</h2>
        <Link className="button btn-lg lx-magnetic" to="/eventos">Explorar eventos <ArrowRight size={18} aria-hidden /></Link>
      </section>
    </main>

    <footer className="lx-footer">
      <div><span className="lx-footer-logo">QPass</span><p>Experiencias conectadas.<br />Momentos inolvidables.</p></div>
      <div><b>Explora</b><Link to="/eventos">Eventos</Link><Link to="/about">Nosotros</Link></div>
      <div><b>Cuenta</b><Link to="/login">Ingresar</Link><Link to="/register">Crear cuenta</Link></div>
      <div><b>Ayuda</b><Link to="/contact">Contacto</Link><span>© {new Date().getFullYear()} QPass · Tu pase a cada evento</span></div>
    </footer>
  </div>;
}
