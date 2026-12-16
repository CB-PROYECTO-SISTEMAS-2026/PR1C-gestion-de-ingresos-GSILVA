import { useRef } from 'react';
import { Link } from 'react-router-dom';
import { ArrowRight, CalendarRange, DoorOpen, Fingerprint, Headphones, Landmark, LockKeyhole, ScanLine, ScrollText, ShieldCheck, Sparkles, Store, WalletCards } from 'lucide-react';
import PublicNav from '../components/PublicNav';
import { useMarketingMotion, useSmoothScroll } from '../components/motion';

const pillars = [
  { icon: Sparkles, title: 'La experiencia primero', copy: 'Cada flujo se diseña para que la persona entre rápido, pague sin efectivo y disfrute del evento sin filas innecesarias.' },
  { icon: ShieldCheck, title: 'Confianza verificable', copy: 'Las reglas viven en el servidor: permisos, saldos, stock e identidad se validan en cada operación, no solo en la pantalla.' },
  { icon: CalendarRange, title: 'Eventos de cualquier tamaño', copy: 'Un evento de una noche o un festival de varios días: el mismo sistema, con aforo, entradas y acceso por jornada.' },
  { icon: Store, title: 'Negocios con control', copy: 'Las tiendas venden con puntos, controlan su inventario y reciben su liquidación con comprobante.' },
];

const journey = [
  ['01', 'Publicación', 'Administración crea el evento con su identidad visual, jornadas, entradas por día o pase completo, negocios y personal.'],
  ['02', 'Compra', 'La persona elige su entrada, paga con el QR bancario oficial y sube su comprobante. Puede comprar para amigos: cada uno recibe su invitación por correo.'],
  ['03', 'Acceso', 'Con el pago aprobado obtiene su QR o manilla. En la puerta, el supervisor ve la foto y confirma la entrada de la jornada correcta.'],
  ['04', 'Consumo', 'Recarga puntos en la billetera del evento con su mismo QR y compra en las tiendas. El stock y el saldo se descuentan juntos.'],
  ['05', 'Cierre', 'Las cajas se declaran y revisan, el saldo sobrante puede devolverse antes de vencer y cada negocio cobra su liquidación.'],
] as const;

const safety = [
  [Fingerprint, 'Verificación humana', 'La fotografía del titular aparece en cada punto de control. No usamos reconocimiento facial ni guardamos datos biométricos.'],
  [LockKeyhole, 'Credenciales protegidas', 'Los QR no contienen datos personales ni saldo; los enlaces por correo vencen y funcionan una sola vez.'],
  [WalletCards, 'Puntos que no se mezclan', 'Cada evento tiene su billetera. Los puntos no se transfieren entre personas ni entre eventos.'],
  [ScrollText, 'Todo queda registrado', 'Accesos, recargas, ventas, ajustes, cajas y liquidaciones guardan quién, cuándo, dónde y por qué.'],
] as const;

export function About() {
  const root = useRef<HTMLElement>(null);
  useSmoothScroll();
  useMarketingMotion(root);
  return <><PublicNav /><main ref={root} className="about">
    <section className="about-hero">
      <div className="about-hero-media" data-parallax="0.3" aria-hidden />
      <div>
        <span className="about-kicker" data-reveal>SOBRE QPASS</span>
        <h1 data-reveal data-delay="0.05">Hacemos que el evento <em>fluya.</em></h1>
        <p data-reveal data-delay="0.12">QPass conecta entradas, acceso, pagos sin efectivo y operación en un solo sistema, para que quienes asisten vivan el momento y quienes trabajan tengan el control.</p>
        <div className="ed-cta-row" data-reveal data-delay="0.18"><Link className="button btn-lg" to="/eventos">Explorar eventos <ArrowRight size={18} aria-hidden /></Link><a className="btn btn-ghost btn-lg" href="#como-operamos">Cómo operamos</a></div>
      </div>
    </section>

    <section className="about-section about-split">
      <div data-reveal><span className="about-kicker">PROPÓSITO</span><h2>Menos fricción,<br />más experiencia.</h2><p>Un evento involucra a muchas personas: quien compra, quien controla la puerta, quien recarga, quien vende y quien administra. Nuestro propósito es que todas trabajen sobre la misma información, en tiempo real y con reglas claras.</p><p>La visión del servicio es simple: que cada entrada, cada punto y cada boliviano tengan un registro confiable de principio a fin.</p></div>
      <div className="about-pillars" data-stagger>{pillars.map(({ icon: Icon, title, copy }) => <article key={title}><Icon aria-hidden /><h3>{title}</h3><p>{copy}</p></article>)}</div>
    </section>

    <section className="about-section" id="como-operamos">
      <span className="about-kicker" data-reveal>OPERACIÓN DE EVENTOS</span>
      <h2 data-reveal>Así funciona un evento con QPass</h2>
      <ol className="journey" data-stagger>{journey.map(([n, title, copy]) => <li key={n}><span>{n}</span><div><h3>{title}</h3><p>{copy}</p></div></li>)}</ol>
    </section>

    <section className="about-section about-split">
      <div className="about-media" data-reveal><img src="/assets/landing/hands.jpg" alt="Público disfrutando de un concierto" loading="lazy" data-scale-in /></div>
      <div><span className="about-kicker" data-reveal>EXPERIENCIA DEL ASISTENTE</span><h2 data-reveal>Tu evento cabe en tu teléfono.</h2><p data-reveal>Una sola cuenta para todos tus eventos: tus entradas con su QR, la billetera de cada evento con su saldo y fecha de vencimiento, tus compras y tus casos de soporte.</p>
        <ul className="trust-list" data-stagger style={{ marginTop: 22 }}>
          <li><ScanLine aria-hidden /><div><b>Un QR para entrar, recargar y pagar</b><p>El mismo código te identifica en todo el evento.</p></div></li>
          <li><DoorOpen aria-hidden /><div><b>Acceso por jornada</b><p>Tu entrada indica qué días incluye; puedes salir y volver a entrar.</p></div></li>
          <li><Headphones aria-hidden /><div><b>Ayuda cuando la necesitas</b><p>Abre un caso desde tu cuenta y recibe la respuesta por correo.</p></div></li>
        </ul>
      </div>
    </section>

    <section className="about-section">
      <span className="about-kicker" data-reveal>SEGURIDAD</span>
      <h2 data-reveal>Seguridad que se puede explicar</h2>
      <div className="about-pillars" data-stagger style={{ marginTop: 30 }}>{safety.map(([Icon, title, copy]) => <article key={title}><Icon aria-hidden /><h3>{title}</h3><p>{copy}</p></article>)}</div>
    </section>

    <section className="about-section about-split">
      <div data-reveal><span className="about-kicker">TECNOLOGÍA</span><h2>Construido para el día del evento.</h2><p>Operaciones transaccionales que no se duplican aunque alguien presione dos veces, escáner de QR desde el navegador, reportes exportables y una interfaz pensada para pantallas pequeñas y conexiones exigentes.</p>
        <div className="tech-strip">{['Transacciones atómicas', 'Operaciones idempotentes', 'Auditoría por evento', 'Correos transaccionales', 'Mapas abiertos', 'Accesible y responsive'].map(item => <span key={item}>{item}</span>)}</div>
      </div>
      <div className="about-pillars" data-stagger>
        <article><Landmark aria-hidden /><h3>Liquidaciones claras</h3><p>Calculadas con las ventas registradas y entregadas con verificación de identidad y comprobante.</p></article>
        <article><Store aria-hidden /><h3>Inventario en vivo</h3><p>El stock baja con cada venta; los productos agotados dejan de ofrecerse automáticamente.</p></article>
      </div>
    </section>

    <section className="about-cta" data-reveal><h2>¿Listo para tu próximo evento?</h2><p>Explora la agenda o escríbenos desde soporte si necesitas ayuda con tu cuenta.</p><div className="ed-cta-row"><Link className="button btn-lg" to="/eventos">Ver eventos</Link><Link className="btn btn-secondary btn-lg" to="/contact">Contacto</Link></div></section>
  </main></>;
}

export function Contact() {
  return <><PublicNav /><main className="public-page static-page"><span>CONTACTO Y AYUDA</span><h1>Estamos aquí<br /><em>para ayudarte.</em></h1><p>Si necesitas ayuda con entradas, pagos, acceso, billetera o tu fotografía, crea un caso desde tu cuenta. Podrás consultar su estado y recibirás la respuesta de administración por correo.</p><div className="ed-cta-row"><Link className="button" to="/support">Abrir soporte</Link><Link className="btn btn-ghost" to="/eventos">Ver eventos</Link></div></main></>;
}
