import { useEffect, useRef } from 'react';

/**
 * Chispas de luz que suben lentamente y se apartan del puntero. Canvas 2D liviano:
 * se pausa fuera de pantalla o con la pestaña oculta y no se dibuja con «reducir movimiento».
 */
export default function HeroParticles({ density = 70 }: { density?: number }) {
  const ref = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    const canvas = ref.current;
    if (!canvas || typeof window.matchMedia !== 'function' || matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    const colors = ['124,92,252', '34,211,238', '244,114,182', '255,255,255'];
    let w = 0, h = 0, raf = 0, visible = true;
    const pointer = { x: -9999, y: -9999 };
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    const count = window.innerWidth < 700 ? Math.round(density / 2) : density;
    const dots = Array.from({ length: count }, () => ({ x: Math.random(), y: Math.random(), r: 0.6 + Math.random() * 2.2, s: 0.15 + Math.random() * 0.55, a: 0.25 + Math.random() * 0.6, c: colors[Math.floor(Math.random() * colors.length)], dx: 0, dy: 0, p: Math.random() * Math.PI * 2 }));
    const resize = () => { const box = canvas.getBoundingClientRect(); w = box.width; h = box.height; canvas.width = w * dpr; canvas.height = h * dpr; ctx.setTransform(dpr, 0, 0, dpr, 0, 0); };
    const draw = () => {
      ctx.clearRect(0, 0, w, h);
      for (const d of dots) {
        d.y -= d.s / Math.max(h, 1); d.p += 0.012;
        if (d.y < -0.02) { d.y = 1.02; d.x = Math.random(); }
        const px = d.x * w + Math.sin(d.p) * 8, py = d.y * h;
        const ddx = px - pointer.x, ddy = py - pointer.y, dist = Math.hypot(ddx, ddy);
        if (dist < 140) { d.dx += (ddx / (dist || 1)) * 1.6; d.dy += (ddy / (dist || 1)) * 1.6; }
        d.dx *= 0.92; d.dy *= 0.92;
        const x = px + d.dx, y = py + d.dy;
        const glow = ctx.createRadialGradient(x, y, 0, x, y, d.r * 5);
        glow.addColorStop(0, `rgba(${d.c},${d.a})`); glow.addColorStop(1, `rgba(${d.c},0)`);
        ctx.fillStyle = glow; ctx.beginPath(); ctx.arc(x, y, d.r * 5, 0, Math.PI * 2); ctx.fill();
      }
      raf = visible && !document.hidden ? requestAnimationFrame(draw) : 0;
    };
    const start = () => { if (!raf) raf = requestAnimationFrame(draw); };
    const move = (event: PointerEvent) => { const box = canvas.getBoundingClientRect(); pointer.x = event.clientX - box.left; pointer.y = event.clientY - box.top; };
    const leave = () => { pointer.x = pointer.y = -9999; };
    const observer = new IntersectionObserver(([entry]) => { visible = entry.isIntersecting; if (visible) start(); });
    observer.observe(canvas);
    resize(); start();
    window.addEventListener('resize', resize);
    window.addEventListener('pointermove', move, { passive: true });
    document.addEventListener('pointerleave', leave);
    const onVisibility = () => { if (!document.hidden) start(); };
    document.addEventListener('visibilitychange', onVisibility);
    return () => { cancelAnimationFrame(raf); observer.disconnect(); window.removeEventListener('resize', resize); window.removeEventListener('pointermove', move); document.removeEventListener('pointerleave', leave); document.removeEventListener('visibilitychange', onVisibility); };
  }, [density]);
  return <canvas ref={ref} className="lx-particles" aria-hidden />;
}
