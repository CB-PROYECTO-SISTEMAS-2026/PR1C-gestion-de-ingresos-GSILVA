import * as THREE from 'three';
import { type Quality, damp, disposeTree, makeRenderer, neonEnvironment } from './kit';

/**
 * Escena pequeña de "estudio" para mostrar objetos (vitrina, laboratorio de manillas, mini escenas de la app).
 * Fondo transparente: el diseño de la página queda detrás. Solo dibuja mientras está en pantalla.
 */
export class PropStage {
  readonly renderer: THREE.WebGLRenderer;
  readonly scene = new THREE.Scene();
  readonly camera = new THREE.PerspectiveCamera(30, 1, 0.1, 200);
  time = 0;
  private raf = 0;
  private running = false;
  private last = 0;
  private frames: ((t: number, dt: number) => void)[] = [];
  private env: THREE.Texture;
  private observer?: IntersectionObserver;
  private resizeObserver?: ResizeObserver;

  constructor(private canvas: HTMLCanvasElement, quality: Quality, palette?: string[]) {
    this.renderer = makeRenderer(canvas, quality, { alpha: true, antialias: true });
    this.env = neonEnvironment(this.renderer, palette ?? ['#7c5cfc', '#22d3ee', '#f472b6', '#ffffff']);
    this.scene.environment = this.env;
    this.scene.environmentIntensity = 0.9;
    const key = new THREE.DirectionalLight('#ffffff', 2.1);
    key.position.set(3, 5, 7);
    const rimA = new THREE.PointLight('#7c5cfc', 40, 30, 2); rimA.position.set(-5, 2, -3);
    const rimB = new THREE.PointLight('#22d3ee', 34, 30, 2); rimB.position.set(5, -1.5, -2);
    this.scene.add(key, rimA, rimB, new THREE.HemisphereLight('#c9d2ff', '#1a1530', 0.7));
    this.camera.position.set(0, 0, 10);
    if (typeof IntersectionObserver !== 'undefined') {
      this.observer = new IntersectionObserver(([entry]) => this.setActive(entry.isIntersecting), { rootMargin: '120px' });
      this.observer.observe(canvas);
    } else this.setActive(true);
    if (typeof ResizeObserver !== 'undefined') {
      this.resizeObserver = new ResizeObserver(() => this.resize());
      this.resizeObserver.observe(canvas);
    }
    this.resize();
  }

  onFrame(cb: (t: number, dt: number) => void) {
    this.frames.push(cb);
    return () => { this.frames = this.frames.filter((f) => f !== cb); };
  }

  setActive(active: boolean) {
    if (active === this.running) return;
    this.running = active;
    if (active) { this.last = performance.now(); this.raf = requestAnimationFrame(this.loop); } else cancelAnimationFrame(this.raf);
  }

  resize() {
    const rect = this.canvas.getBoundingClientRect();
    const w = Math.max(1, Math.round(rect.width)), h = Math.max(1, Math.round(rect.height));
    this.renderer.setSize(w, h, false);
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
    this.renderer.render(this.scene, this.camera);
  }

  render() { this.renderer.render(this.scene, this.camera); }

  dispose() {
    this.setActive(false);
    this.observer?.disconnect();
    this.resizeObserver?.disconnect();
    disposeTree(this.scene);
    this.env.dispose();
    this.renderer.dispose();
    this.frames = [];
  }

  private loop = () => {
    if (!this.running) return;
    this.raf = requestAnimationFrame(this.loop);
    const now = performance.now();
    const dt = Math.min((now - this.last) / 1000, 0.05);
    this.last = now;
    this.time += dt;
    for (const frame of this.frames) frame(this.time, dt);
    this.renderer.render(this.scene, this.camera);
  };
}

/**
 * Girar un objeto arrastrando (mouse o dedo) con inercia; cuando nadie lo toca, gira solo despacio.
 * Devuelve la función de actualización por cuadro y la limpieza de eventos.
 */
export function dragSpin(element: HTMLElement, object: THREE.Object3D, { idle = 0.35, tilt = 0.35, baseX = 0 } = {}) {
  let dragging = false, lastX = 0, lastY = 0, vy = idle, rx = baseX, targetRx = baseX, idleTimer = 0;
  const down = (e: PointerEvent) => { dragging = true; lastX = e.clientX; lastY = e.clientY; element.setPointerCapture?.(e.pointerId); element.classList.add('is-grabbing'); };
  const move = (e: PointerEvent) => {
    if (!dragging) return;
    const dx = e.clientX - lastX, dy = e.clientY - lastY;
    lastX = e.clientX; lastY = e.clientY;
    object.rotation.y += dx * 0.012;
    vy = dx * 0.6;
    targetRx = Math.max(baseX - tilt, Math.min(baseX + tilt, targetRx + dy * 0.006));
  };
  const up = () => { dragging = false; idleTimer = 0; element.classList.remove('is-grabbing'); };
  element.addEventListener('pointerdown', down);
  element.addEventListener('pointermove', move);
  element.addEventListener('pointerup', up);
  element.addEventListener('pointercancel', up);
  return {
    update(dt: number) {
      if (!dragging) {
        idleTimer += dt;
        vy = damp(vy, idle, 1.6, dt);
        object.rotation.y += vy * dt;
        if (idleTimer > 1.5) targetRx = damp(targetRx, baseX, 1.5, dt);
      }
      rx = damp(rx, targetRx, 8, dt);
      object.rotation.x = rx;
    },
    dispose() {
      element.removeEventListener('pointerdown', down);
      element.removeEventListener('pointermove', move);
      element.removeEventListener('pointerup', up);
      element.removeEventListener('pointercancel', up);
    },
  };
}
