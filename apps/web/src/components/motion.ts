import { useEffect, useLayoutEffect, type RefObject } from 'react';
import gsap from 'gsap';
import { ScrollTrigger } from 'gsap/ScrollTrigger';


/** En entornos sin matchMedia (pruebas, SSR) no se anima nada. */
const supported = () => typeof window !== 'undefined' && typeof window.matchMedia === 'function';
const reduced = () => !supported() || matchMedia('(prefers-reduced-motion: reduce)').matches;
let registered = false;
/** Registro diferido: ScrollTrigger consulta matchMedia al registrarse. */
const ensureScrollTrigger = () => { if (!registered) { gsap.registerPlugin(ScrollTrigger); registered = true; } };

type LenisLike = { scrollTo: (target: number, options?: { duration?: number; immediate?: boolean }) => void };
let activeLenis: LenisLike | null = null;

/** Desplaza la página a una posición, con Lenis si está activo (así no "pelea" con el scroll suave). */
export function scrollToY(y: number, duration = 1.6) {
  if (activeLenis) { activeLenis.scrollTo(y, { duration }); return; }
  window.scrollTo({ top: y, behavior: reduced() ? 'auto' : 'smooth' });
}

/**
 * Scroll suave (Lenis) solo en páginas públicas, con puntero fino y sin "reducir movimiento".
 * Lenis comparte el reloj de GSAP, así ScrollTrigger y el parallax se mantienen sincronizados.
 * Las pantallas operativas (escáner, cobros, puerta) nunca lo activan.
 */
export function useSmoothScroll() {
  useEffect(() => {
    if (reduced() || !matchMedia('(pointer: fine)').matches) return;
    let destroy: (() => void) | undefined;
    let cancelled = false;
    ensureScrollTrigger();
    void import('lenis').then(({ default: Lenis }) => {
      if (cancelled) return;
      const lenis = new Lenis({ duration: 1.05, smoothWheel: true, wheelMultiplier: 0.95 });
      lenis.on('scroll', ScrollTrigger.update);
      const tick = (time: number) => lenis.raf(time * 1000);
      gsap.ticker.add(tick);
      gsap.ticker.lagSmoothing(0);
      activeLenis = lenis;
      destroy = () => { gsap.ticker.remove(tick); lenis.destroy(); if (activeLenis === lenis) activeLenis = null; };
    });
    return () => { cancelled = true; destroy?.(); };
  }, []);
}

/**
 * Animaciones comunes de páginas de marketing, todas con transform/opacity:
 * - `[data-reveal]`: aparece al entrar en pantalla (con `data-delay` opcional).
 * - `[data-parallax="0.2"]`: se desplaza a otra velocidad que el scroll.
 * - `[data-scale-in]`: imagen que se acerca suavemente mientras cruza la pantalla.
 * - `[data-count]`: contador hasta su valor real (solo cifras reales del sistema).
 */
export function useMarketingMotion(root: RefObject<HTMLElement | null>, deps: unknown[] = []) {
  useLayoutEffect(() => {
    if (!root.current || !supported()) return;
    ensureScrollTrigger();
    const mm = gsap.matchMedia(root.current);
    mm.add({ full: '(min-width: 801px) and (prefers-reduced-motion: no-preference)', compact: '(max-width: 800px) and (prefers-reduced-motion: no-preference)' }, (context) => {
      const { full } = context.conditions as { full: boolean; compact: boolean };
      for (const element of gsap.utils.toArray<HTMLElement>('[data-reveal]')) {
        gsap.from(element, { opacity: 0, y: full ? 44 : 24, duration: 0.9, delay: Number(element.dataset.delay || 0), ease: 'power3.out', scrollTrigger: { trigger: element, start: 'top 88%', once: true } });
      }
      for (const group of gsap.utils.toArray<HTMLElement>('[data-stagger]')) {
        gsap.from(group.children, { opacity: 0, y: 30, duration: 0.8, stagger: 0.08, ease: 'power3.out', scrollTrigger: { trigger: group, start: 'top 85%', once: true } });
      }
      if (full) {
        for (const element of gsap.utils.toArray<HTMLElement>('[data-parallax]')) {
          const speed = Number(element.dataset.parallax || 0.2);
          gsap.fromTo(element, { yPercent: -speed * 50 }, { yPercent: speed * 50, ease: 'none', scrollTrigger: { trigger: element.parentElement ?? element, start: 'top bottom', end: 'bottom top', scrub: 0.4 } });
        }
        for (const element of gsap.utils.toArray<HTMLElement>('[data-scale-in]')) {
          gsap.fromTo(element, { scale: 1.16 }, { scale: 1, ease: 'none', scrollTrigger: { trigger: element, start: 'top bottom', end: 'bottom top', scrub: 0.5 } });
        }
      }
      for (const element of gsap.utils.toArray<HTMLElement>('[data-count]')) {
        const target = Number(element.dataset.count);
        if (!Number.isFinite(target)) continue;
        const counter = { value: 0 };
        gsap.to(counter, { value: target, duration: 1.4, ease: 'power2.out', scrollTrigger: { trigger: element, start: 'top 90%', once: true }, onUpdate: () => { element.textContent = Math.round(counter.value).toLocaleString('es-BO'); } });
      }
    });
    return () => mm.revert();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [root, ...deps]);
}

/** Inclinación 3D sutil que sigue al puntero (tarjetas destacadas). Desactivada con movimiento reducido o táctil. */
export function useTilt(root: RefObject<HTMLElement | null>, selector = '[data-tilt]') {
  useEffect(() => {
    if (!root.current || reduced() || !matchMedia('(pointer: fine)').matches) return;
    const cards = Array.from(root.current.querySelectorAll<HTMLElement>(selector));
    const handlers = cards.map(card => {
      const rx = gsap.quickTo(card, 'rotationX', { duration: 0.6, ease: 'power3.out' });
      const ry = gsap.quickTo(card, 'rotationY', { duration: 0.6, ease: 'power3.out' });
      gsap.set(card, { transformPerspective: 900 });
      const move = (event: PointerEvent) => { const box = card.getBoundingClientRect(); ry(((event.clientX - box.left) / box.width - 0.5) * 8); rx(-((event.clientY - box.top) / box.height - 0.5) * 8); card.style.setProperty('--mx', `${event.clientX - box.left}px`); card.style.setProperty('--my', `${event.clientY - box.top}px`); };
      const leave = () => { rx(0); ry(0); };
      card.addEventListener('pointermove', move); card.addEventListener('pointerleave', leave);
      return () => { card.removeEventListener('pointermove', move); card.removeEventListener('pointerleave', leave); };
    });
    return () => handlers.forEach(off => off());
  });
}
