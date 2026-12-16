import { useEffect, useRef, useState } from 'react';
import { canUseWebGL } from '../three/support';

export type ShowpieceKind = 'ticket' | 'orbit' | 'coin';
export type ShowpieceData = { event?: string; holder?: string; day?: string; kind?: string; colorA?: string; colorB?: string };

type Api = { update: (data: ShowpieceData) => void };

/**
 * Pieza 3D decorativa (entrada, órbita de credenciales o moneda de puntos) que se puede girar con el mouse o el dedo.
 * Carga three.js solo cuando hace falta; sin WebGL o con "reducir movimiento" no dibuja nada y la página queda igual.
 */
export default function Showpiece3D({ kind, data = {}, className = '' }: { kind: ShowpieceKind; data?: ShowpieceData; className?: string }) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const api = useRef<Api | null>(null);
  const latest = useRef(data);
  latest.current = data;
  const [ready, setReady] = useState(false);
  const [off, setOff] = useState(() => !canUseWebGL());

  useEffect(() => {
    const node = canvas.current;
    if (!node || !canUseWebGL()) return;
    let disposed = false;
    let cleanup = () => undefined as void;
    void (async () => {
      try {
        const kit = await import('../three/kit');
        if (!kit.webglAvailable()) { setOff(true); return; }
        const [{ PropStage, dragSpin }, props, THREE] = await Promise.all([import('../three/stage'), import('../three/props'), import('three')]);
        await kit.fontsReady();
        if (disposed) return;
        const still = kit.reducedMotion();
        const stage = new PropStage(node, kit.pickQuality());
        const d = latest.current;
        const ticketData = () => ({ event: latest.current.event ?? 'Tu evento', holder: latest.current.holder ?? 'Tu nombre', day: latest.current.day ?? 'Pase completo', kind: latest.current.kind, colorA: latest.current.colorA, colorB: latest.current.colorB });
        const root = new THREE.Group();
        stage.scene.add(root);
        const disposers: (() => void)[] = [];

        if (kind === 'ticket') {
          stage.camera.position.set(0, 0.2, 9.5);
          const ticket = props.makeTicket(ticketData(), { emissive: 0.4 });
          ticket.group.scale.setScalar(1.12);
          root.add(ticket.group);
          const spin = dragSpin(node, root, { idle: still ? 0 : 0.32, tilt: 0.35, baseX: -0.08 });
          disposers.push(() => spin.dispose());
          root.rotation.y = -0.45;
          stage.onFrame((t, dt) => { spin.update(dt); ticket.group.position.y = still ? 0 : Math.sin(t * 1.2) * 0.1; });
          api.current = { update: () => ticket.update(ticketData()) };
        } else if (kind === 'coin') {
          stage.camera.position.set(0, 0, 8);
          const coin = props.makeCoin();
          coin.group.scale.setScalar(1.45);
          root.add(coin.group);
          const spin = dragSpin(node, root, { idle: still ? 0 : 0.9, tilt: 0.3 });
          disposers.push(() => spin.dispose());
          stage.onFrame((t, dt) => { spin.update(dt); root.position.y = still ? 0 : Math.sin(t * 1.6) * 0.12; });
          api.current = { update: () => undefined };
        } else {
          // Órbita: entrada, manilla, teléfono y monedas girando alrededor de un núcleo de luz.
          stage.camera.position.set(0, 1.2, 13);
          stage.camera.lookAt(0, 0, 0);
          const ticket = props.makeTicket(ticketData());
          ticket.group.scale.setScalar(0.72);
          const band = props.makeWristband({ event: d.event ?? 'QPass', holder: d.holder ?? 'Tu nombre', day: d.day ?? 'Pase completo', color: d.colorA ?? '#7c5cfc' });
          band.group.scale.setScalar(0.95);
          band.group.rotation.x = 0.5;
          const phone = props.makePhone('wallet', { title: d.event ?? 'Tu evento', balance: 350, color: d.colorA ?? '#7c5cfc' });
          phone.group.scale.setScalar(0.62);
          const coinA = props.makeCoin(); coinA.group.scale.setScalar(0.6);
          const coinB = props.makeCoin(); coinB.group.scale.setScalar(0.42);
          const items = [ticket.group, band.group, phone.group, coinA.group, coinB.group].map((object, i) => {
            const holder = new THREE.Group();
            holder.add(object);
            root.add(holder);
            return { holder, object, angle: (i / 5) * Math.PI * 2, radius: i < 3 ? 3.4 : 2.2, lift: [0.6, -0.9, 0.2, 1.4, -1.5][i] };
          });
          const core = new THREE.Mesh(new THREE.IcosahedronGeometry(0.7, 3), new THREE.MeshStandardMaterial({ color: '#1a1240', emissive: new THREE.Color(d.colorA ?? '#7c5cfc'), emissiveIntensity: 1.6, roughness: 0.2, metalness: 0.6, wireframe: true }));
          root.add(core);
          const ring = new THREE.Mesh(new THREE.TorusGeometry(3.4, 0.012, 8, 200), kit.glow('#22d3ee', 1.4));
          ring.rotation.x = Math.PI / 2;
          root.add(ring);
          let px = 0, py = 0, tx = 0, ty = 0;
          const move = (e: PointerEvent) => { tx = (e.clientX / innerWidth - 0.5) * 2; ty = (e.clientY / innerHeight - 0.5) * 2; };
          window.addEventListener('pointermove', move, { passive: true });
          disposers.push(() => window.removeEventListener('pointermove', move));
          root.rotation.x = 0.28;
          stage.onFrame((t, dt) => {
            const speed = still ? 0 : 0.22;
            px = kit.damp(px, tx, 2.5, dt); py = kit.damp(py, ty, 2.5, dt);
            root.rotation.y = px * 0.35;
            root.rotation.x = 0.28 + py * 0.15;
            for (const it of items) {
              const a = it.angle + t * speed;
              it.holder.position.set(Math.cos(a) * it.radius, it.lift + Math.sin(t * 0.9 + it.angle) * 0.15, Math.sin(a) * it.radius);
              it.object.rotation.y = -a + Math.PI / 2 + Math.sin(t * 0.7 + it.angle) * 0.3;
            }
            core.rotation.set(t * 0.3, t * 0.4, 0);
          });
          api.current = { update: () => ticket.update(ticketData()) };
        }
        setReady(true);
        cleanup = () => { disposers.forEach((fn) => fn()); stage.dispose(); api.current = null; };
        if (disposed) cleanup();
      } catch (error) {
        console.error('No se pudo iniciar la pieza 3D', error);
        setOff(true);
      }
    })();
    return () => { disposed = true; cleanup(); };
  }, [kind]);

  const key = JSON.stringify(data);
  useEffect(() => { api.current?.update(latest.current); }, [key]);

  if (off) return null;
  return <div className={`showpiece${ready ? ' is-ready' : ''} ${className}`} aria-hidden><canvas ref={canvas} /></div>;
}
