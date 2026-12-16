import { useLayoutEffect, type RefObject } from 'react';
import gsap from 'gsap';
import { ScrollTrigger } from 'gsap/ScrollTrigger';

gsap.registerPlugin(ScrollTrigger);

/**
 * Coreografía de la landing. Todo se anima con transform, opacity o clip-path (sin recalcular desenfoques).
 * `gsap.matchMedia` reconstruye o revierte las animaciones al cambiar de breakpoint o de preferencia de movimiento.
 * `eventCount` reconstruye el carrusel horizontal cuando llegan los eventos.
 */
export function useLandingMotion(root: RefObject<HTMLElement | null>, eventCount = 0) {
  useLayoutEffect(() => {
    if (!root.current || typeof window.matchMedia !== 'function') return;
    const scope = root.current;
    const mm = gsap.matchMedia(scope);
    mm.add({
      desktop: '(min-width: 901px) and (prefers-reduced-motion: no-preference)',
      compact: '(max-width: 900px) and (prefers-reduced-motion: no-preference)',
      reduced: '(prefers-reduced-motion: reduce)',
    }, (context) => {
      const { desktop, reduced } = context.conditions as { desktop: boolean; compact: boolean; reduced: boolean };
      progressBar();
      if (reduced) return;
      marqueeVelocity();
      expansion();
      gallery(desktop);
      if (!desktop) return;
      horizontalEvents();
      const stopMagnetic = magnetic(scope);
      return () => { stopMagnetic(); };
    });
    // Las imágenes cambian alturas: se recalculan las posiciones al terminar de cargar.
    const refresh = () => ScrollTrigger.refresh();
    window.addEventListener('load', refresh);
    const timer = window.setTimeout(refresh, 900);
    return () => { window.removeEventListener('load', refresh); window.clearTimeout(timer); mm.revert(); };
  }, [root, eventCount]);
}

/** Barra de progreso de lectura (arriba de la página). */
function progressBar() {
  gsap.fromTo('.lx-progress i', { scaleX: 0 }, { scaleX: 1, ease: 'none', scrollTrigger: { trigger: document.documentElement, start: 'top top', end: 'bottom bottom', scrub: 0.2 } });
}




/** La cinta se inclina y acelera según la velocidad del scroll. */
function marqueeVelocity() {
  const rows = gsap.utils.toArray<HTMLElement>('.lx-marquee-row');
  if (!rows.length) return;
  const skew = gsap.quickTo(rows, 'skewX', { duration: 0.5, ease: 'power3.out' });
  ScrollTrigger.create({ trigger: '.lx-marquee', start: 'top bottom', end: 'bottom top', onUpdate: (self) => skew(gsap.utils.clamp(-8, 8, self.getVelocity() / -300)) });
  gsap.fromTo('.lx-marquee', { rotation: -2 }, { rotation: 1, ease: 'none', scrollTrigger: { trigger: '.lx-marquee', start: 'top bottom', end: 'bottom top', scrub: 0.5 } });
}

/** Eventos en carrusel horizontal: la sección se fija y el riel avanza con el scroll vertical. */
function horizontalEvents() {
  const track = document.querySelector<HTMLElement>('.lx-events-track');
  const pin = document.querySelector<HTMLElement>('.lx-events-pin');
  if (!track || !pin) return;
  const distance = () => Math.max(0, track.scrollWidth - track.clientWidth);
  if (distance() < 40) return;
  gsap.to(track, { x: () => -distance(), ease: 'none', scrollTrigger: { trigger: pin, start: 'top top', end: () => `+=${distance()}`, pin: true, scrub: 0.6, invalidateOnRefresh: true, anticipatePin: 1 } });
}


/** La foto empieza recortada como una tarjeta y se abre hasta ocupar toda la pantalla. */
function expansion() {
  gsap.fromTo('.lx-expansion-frame', { clipPath: 'inset(14% 16% 14% 16% round 40px)' }, { clipPath: 'inset(0% 0% 0% 0% round 0px)', ease: 'none', scrollTrigger: { trigger: '.lx-expansion', start: 'top 80%', end: 'top top', scrub: 0.5 } });
  gsap.fromTo('.lx-expansion-frame img', { scale: 1.3 }, { scale: 1, ease: 'none', scrollTrigger: { trigger: '.lx-expansion', start: 'top bottom', end: 'bottom top', scrub: 0.5 } });
  gsap.from('.lx-expansion-copy > *', { y: 60, opacity: 0, stagger: 0.12, duration: 1, ease: 'power3.out', scrollTrigger: { trigger: '.lx-expansion', start: 'top 35%' } });
}

/** Columnas de fotos que se desplazan a velocidades distintas (parallax por columnas). */
function gallery(desktop: boolean) {
  for (const col of gsap.utils.toArray<HTMLElement>('.lx-gallery-col')) {
    const speed = Number(col.dataset.speed || 0) * (desktop ? 1 : 0.5);
    gsap.fromTo(col, { yPercent: -speed }, { yPercent: speed, ease: 'none', scrollTrigger: { trigger: '.lx-gallery', start: 'top bottom', end: 'bottom top', scrub: 0.5 } });
  }
  gsap.from('.lx-gallery figure', { scale: 0.9, opacity: 0, duration: 1, stagger: 0.06, ease: 'power3.out', scrollTrigger: { trigger: '.lx-gallery-cols', start: 'top 85%' } });
}

/** Botones magnéticos: se acercan suavemente al puntero. */
function magnetic(scope: HTMLElement) {
  const offs = Array.from(scope.querySelectorAll<HTMLElement>('.lx-magnetic')).map((el) => {
    const x = gsap.quickTo(el, 'x', { duration: 0.6, ease: 'elastic.out(1, 0.4)' });
    const y = gsap.quickTo(el, 'y', { duration: 0.6, ease: 'elastic.out(1, 0.4)' });
    const move = (e: PointerEvent) => { const b = el.getBoundingClientRect(); x((e.clientX - b.left - b.width / 2) * 0.35); y((e.clientY - b.top - b.height / 2) * 0.45); };
    const leave = () => { x(0); y(0); };
    el.addEventListener('pointermove', move); el.addEventListener('pointerleave', leave);
    return () => { el.removeEventListener('pointermove', move); el.removeEventListener('pointerleave', leave); };
  });
  return () => offs.forEach((off) => off());
}
