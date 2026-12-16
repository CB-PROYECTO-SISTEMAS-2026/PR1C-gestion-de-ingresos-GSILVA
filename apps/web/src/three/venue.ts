import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';
import { EffectComposer } from 'three/examples/jsm/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/examples/jsm/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/examples/jsm/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/examples/jsm/postprocessing/OutputPass.js';
import {
  FONT, type Quality, beam, canvasTexture, clamp01, damp, disposeTree, easeInOutCubic, fontsReady, glow as kitGlow, glowPoints,
  makeRenderer, neonEnvironment, neonSign as kitNeonSign, seeded, smoother,
} from './kit';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { makePhone, makeTicket } from './props';

/**
 * "Una noche en el recinto": un festival nocturno construido por código, con la cordillera de fondo,
 * la ciudad encendida y cada módulo del sistema convertido en un lugar (boletería, puerta, recargas,
 * tiendas y escenario). La cámara lo recorre según el avance del scroll.
 */

export type Vec3 = [number, number, number];
export type TourStop = { id: string; pos: Vec3; target: Vec3; fov: number };

export const TOUR_STOPS: TourStop[] = [
  { id: 'ciudad', pos: [66, 66, 124], target: [-20, 2, -2], fov: 44 },
  { id: 'boleteria', pos: [32, 8.8, 76], target: [19, 5.4, 55], fov: 46 },
  { id: 'puerta', pos: [12.5, 4.6, 57], target: [-1.2, 2.2, 40], fov: 50 },
  { id: 'recargas', pos: [-11.2, 4.7, 31], target: [-20.4, 4.5, 25.8], fov: 52 },
  { id: 'tiendas', pos: [13, 4.0, 21], target: [25.5, 2.9, 10.5], fov: 44 },
  { id: 'escenario', pos: [3, 8.4, 5], target: [0, 6.8, -42], fov: 54 },
];

/** Puntos del mundo a los que se anclan los pines y tarjetas HTML. */
export const ANCHORS: Record<string, Vec3> = {
  boleteria: [19, 9.4, 55.4],
  kiosk: [19, 2.1, 58.2],
  puerta: [-2.2, 2.0, 41.6],
  turnstile: [5.2, 1.4, 40.2],
  queue: [8.6, 1.9, 49],
  recargas: [-20.4, 7.2, 26],
  pos: [-19.2, 1.5, 25.1],
  tiendas: [23.4, 4.3, 12],
  stock: [23.5, 1.9, 0.2],
  helper: [23.6, 2.6, 24.4],
  escenario: [0, 13.2, -47],
  crowd: [-6, 2.8, -15],
  days: [13.5, 5.2, -36.6],
  caja: [-31.4, 1.7, 5.6],
  cash: [-29.6, 1.5, 9.6],
  oficina: [-32.1, 1.8, -20.4],
  audit: [-32.6, 2.4, -22.8],
};

export type VenueOptions = {
  quality: Quality;
  eventName?: string;
  onEntry?: () => void;
};

type Binding = { pos: THREE.Vector3; cb: (x: number, y: number, visible: boolean) => void };
type CrowdMember = { x: number; z: number; s: number; q: THREE.Quaternion; jump: number; phase: number; group: number; index: number };
type Pose = { left: 'down' | 'up'; right: 'down' | 'up' };
type PersonParts = { clothes: THREE.BufferGeometry; pants: THREE.BufferGeometry; skin: THREE.BufferGeometry; dark: THREE.BufferGeometry };
type Walker = { z: number; x: number; dest: number; speed: number; wait: number; scanned: boolean; scale: number; phase: number };
type Lane = { x: number; walkers: Walker[]; screen: THREE.MeshBasicMaterial; flash: number; arms: THREE.Group; spin: number; spinTarget: number };

/* En el recinto los brillos van más contenidos que en las piezas sueltas: luz de concierto, no fluorescente. */
const glow = (color: THREE.ColorRepresentation, intensity = 2.4) => kitGlow(color, intensity > 1 ? 1 + (intensity - 1) * 0.55 : intensity);
const neonSign = (text: string, color: string, height?: number, intensity = 2.2) => kitNeonSign(text, color, height, intensity * 0.74);

const C = { violet: '#7c5cfc', blue: '#4f7cff', cyan: '#22d3ee', pink: '#f472b6', green: '#2fd28f', amber: '#f6b445', warm: '#ffc98a' };
const LANE_X = [-6.6, -2.2, 2.2, 6.6];
const SCAN_Z = 41.7;
const INTRO_POS = new THREE.Vector3(10, 420, 430);
const INTRO_TARGET = new THREE.Vector3(0, 0, -20);

export class VenueWorld {
  private renderer: THREE.WebGLRenderer;
  private composer!: EffectComposer;
  private scene = new THREE.Scene();
  private camera = new THREE.PerspectiveCamera(42, 1, 0.3, 3000);
  private last = 0;
  private time = 0;
  private raf = 0;
  private running = false;
  private disposed = false;
  private width = 1;
  private height = 1;
  private target = 0;
  private progress = 0;
  private intro = 0;
  private introStarted = false;
  private yaw = 0; private pitch = 0; private yawTarget = 0; private pitchTarget = 0;
  private px = 0; private py = 0; private pxTarget = 0; private pyTarget = 0;
  private bindings: Binding[] = [];
  private posCurve: THREE.CatmullRomCurve3;
  private targetCurve: THREE.CatmullRomCurve3;
  private rand = seeded(11);
  private spherical = new THREE.Spherical();
  private envTexture: THREE.Texture | null = null;
  // Animados
  private timeUniforms: { value: number }[] = [];
  private pointMaterials: THREE.ShaderMaterial[] = [];
  private crowd!: { groups: THREE.InstancedMesh[]; base: CrowdMember[] };
  private personCache = new Map<string, PersonParts>();
  private personMats: { cloth: THREE.Material; skin: THREE.Material; dark: THREE.Material } | null = null;
  private walkers!: { bodies: THREE.InstancedMesh; lanes: Lane[] };
  private rings: { mesh: THREE.Mesh; life: number }[] = [];
  private movers: { object: THREE.Object3D; update: (t: number, dt: number) => void }[] = [];
  private coins!: { mesh: THREE.InstancedMesh; count: number };
  private cars!: { points: THREE.Points; data: { x: number; z: number; v: number }[] };
  private tmp = { m: new THREE.Matrix4(), q: new THREE.Quaternion(), s: new THREE.Vector3(), p: new THREE.Vector3(), v: new THREE.Vector3(), e: new THREE.Euler() };

  constructor(private canvas: HTMLCanvasElement, private options: VenueOptions) {
    this.renderer = makeRenderer(canvas, options.quality);
    this.posCurve = new THREE.CatmullRomCurve3(TOUR_STOPS.map((s) => new THREE.Vector3(...s.pos)), false, 'centripetal');
    this.targetCurve = new THREE.CatmullRomCurve3(TOUR_STOPS.map((s) => new THREE.Vector3(...s.target)), false, 'centripetal');
  }

  /** Construye todo, compila los shaders y deja la primera imagen lista. */
  async init() {
    await fontsReady();
    if (this.disposed) return;
    const { quality } = this.options;
    this.scene.background = new THREE.Color('#05060f');
    this.scene.fog = new THREE.FogExp2('#0d0b26', 0.0026);
    this.envTexture = neonEnvironment(this.renderer);
    this.scene.environment = this.envTexture;
    this.scene.environmentIntensity = 0.55;

    this.buildSky();
    this.buildMountains();
    this.buildCity();
    this.buildGround();
    this.buildFence();
    this.buildGate();
    this.buildBoleteria();
    this.buildRecargas();
    this.buildTiendas();
    this.buildStage();
    this.buildCaja();
    this.buildOficina();
    this.buildFestoons();
    this.buildPeople();

    this.scene.add(new THREE.HemisphereLight('#4b4fb0', '#0a0b18', 0.9));
    const moon = new THREE.DirectionalLight('#a9b8ff', 1.1);
    moon.position.set(-60, 90, -40);
    this.scene.add(moon);

    const target = new THREE.WebGLRenderTarget(1, 1, { type: THREE.HalfFloatType, samples: quality === 'high' ? 4 : 0 });
    this.composer = new EffectComposer(this.renderer, target);
    this.composer.addPass(new RenderPass(this.scene, this.camera));
    const bloom = new UnrealBloomPass(new THREE.Vector2(256, 256), quality === 'high' ? 0.52 : 0.46, 0.42, 0.96);
    this.composer.addPass(bloom);
    this.composer.addPass(new OutputPass());
    this.resize();
    this.applyCamera(0);
    try { await this.renderer.compileAsync(this.scene, this.camera); } catch { /* sin compilación paralela */ }
    if (this.disposed) return;
    this.composer.render();
  }

  /** Empieza la animación de llegada: la cámara baja desde el cielo hasta la ciudad. */
  start() {
    this.introStarted = true;
    this.setActive(true);
  }

  setActive(active: boolean) {
    if (active === this.running || this.disposed) return;
    this.running = active;
    if (active) { this.last = performance.now(); this.raf = requestAnimationFrame(this.frame); } else cancelAnimationFrame(this.raf);
  }

  /** Avance del recorrido entre 0 y 1. */
  setProgress(value: number) { this.target = clamp01(value); }
  /** Mirar alrededor al arrastrar (radianes); vuelve solo al soltar. */
  look(yaw: number, pitch: number) { this.yawTarget = yaw; this.pitchTarget = pitch; }
  /** Paralaje suave según el puntero (-1..1). */
  pointer(x: number, y: number) { this.pxTarget = x; this.pyTarget = y; }
  skipIntro() { this.intro = 1; this.introStarted = true; }

  track(anchor: string | Vec3, cb: Binding['cb']) {
    const point = typeof anchor === 'string' ? ANCHORS[anchor] : anchor;
    if (!point) return () => undefined;
    const binding: Binding = { pos: new THREE.Vector3(...point), cb };
    this.bindings.push(binding);
    return () => { this.bindings = this.bindings.filter((b) => b !== binding); };
  }

  resize() {
    const rect = this.canvas.getBoundingClientRect();
    this.width = Math.max(1, Math.round(rect.width));
    this.height = Math.max(1, Math.round(rect.height));
    this.renderer.setSize(this.width, this.height, false);
    this.camera.aspect = this.width / this.height;
    this.camera.updateProjectionMatrix();
    if (this.composer) { this.composer.setPixelRatio(this.renderer.getPixelRatio()); this.composer.setSize(this.width, this.height); }
  }

  dispose() {
    this.disposed = true;
    this.setActive(false);
    disposeTree(this.scene);
    this.envTexture?.dispose();
    this.composer?.dispose();
    this.renderer.dispose();
    this.bindings = [];
  }

  /* ================================================================ Bucle */

  private frame = () => {
    if (!this.running) return;
    this.raf = requestAnimationFrame(this.frame);
    const now = performance.now();
    const dt = Math.min((now - this.last) / 1000, 0.05);
    this.last = now;
    this.time += dt;
    const t = this.time;
    if (this.introStarted && this.intro < 1) this.intro = Math.min(1, this.intro + dt / 3.6);
    this.progress = damp(this.progress, this.target, 3.4, dt);
    this.yaw = damp(this.yaw, this.yawTarget, 6, dt);
    this.pitch = damp(this.pitch, this.pitchTarget, 6, dt);
    this.px = damp(this.px, this.pxTarget, 2.5, dt);
    this.py = damp(this.py, this.pyTarget, 2.5, dt);
    this.applyCamera(t);
    for (const uniform of this.timeUniforms) uniform.value = t;
    const scale = (this.height * this.renderer.getPixelRatio()) / (2 * Math.tan(THREE.MathUtils.degToRad(this.camera.fov) / 2));
    for (const material of this.pointMaterials) { material.uniforms.uTime.value = t; material.uniforms.uScale.value = scale; material.uniforms.uPixel.value = this.renderer.getPixelRatio(); }
    this.updateCrowd(t);
    this.updateWalkers(dt);
    this.updateCoins(t);
    this.updateCars(dt);
    for (const mover of this.movers) mover.update(t, dt);
    this.composer.render();
    this.updateBindings();
  };

  private poseAt(progress: number, pos: THREE.Vector3, target: THREE.Vector3) {
    const last = TOUR_STOPS.length - 1;
    const s = progress * last;
    const k = Math.min(last - 1, Math.floor(s));
    const f = s - k;
    // Cada parada tiene una pausa: la cámara se detiene mientras se lee el capítulo.
    const eased = k + smoother(clamp01((f - 0.16) / 0.68));
    const u = eased / last;
    this.posCurve.getPoint(u, pos);
    this.targetCurve.getPoint(u, target);
    const local = eased - k;
    return THREE.MathUtils.lerp(TOUR_STOPS[k].fov, TOUR_STOPS[k + 1].fov, local);
  }

  private applyCamera(t: number) {
    const pos = this.tmp.p.set(0, 0, 0);
    const target = this.tmp.v.set(0, 0, 0);
    let fov = this.poseAt(this.progress, pos, target);
    if (this.intro < 1) {
      const e = easeInOutCubic(this.intro);
      pos.lerpVectors(INTRO_POS, pos, e);
      target.lerpVectors(INTRO_TARGET, target, e);
      fov = THREE.MathUtils.lerp(38, fov, e);
    }
    // respiración y paralaje
    pos.x += Math.sin(t * 0.31) * 0.22 + this.px * 0.6;
    pos.y += Math.sin(t * 0.43) * 0.14 + this.py * 0.35;
    const dir = target.sub(pos);
    const spherical = this.spherical.setFromVector3(dir);
    spherical.theta -= this.yaw;
    spherical.phi = THREE.MathUtils.clamp(spherical.phi + this.pitch, 0.25, Math.PI - 0.35);
    dir.setFromSpherical(spherical);
    this.camera.position.copy(pos);
    this.camera.lookAt(pos.x + dir.x, pos.y + dir.y, pos.z + dir.z);
    if (Math.abs(this.camera.fov - fov) > 0.01) { this.camera.fov = fov; this.camera.updateProjectionMatrix(); }
  }

  private updateBindings() {
    if (!this.bindings.length) return;
    this.camera.updateMatrixWorld();
    const v = this.tmp.v;
    for (const binding of this.bindings) {
      v.copy(binding.pos).project(this.camera);
      const visible = v.z < 1 && v.z > -1 && Math.abs(v.x) < 1.1 && Math.abs(v.y) < 1.1;
      binding.cb((v.x * 0.5 + 0.5) * this.width, (-v.y * 0.5 + 0.5) * this.height, visible);
    }
  }

  /* ================================================================ Cielo, cordillera y ciudad */

  private buildSky() {
    const sky = new THREE.Mesh(new THREE.SphereGeometry(1400, 48, 24), new THREE.ShaderMaterial({
      side: THREE.BackSide, depthWrite: false, fog: false,
      uniforms: { uTop: { value: new THREE.Color('#03040c') }, uHorizon: { value: new THREE.Color('#1a1447') }, uGlow: { value: new THREE.Color('#5b2a8a') }, uGlowDir: { value: new THREE.Vector3(0.2, 0, -1).normalize() } },
      vertexShader: 'varying vec3 vDir; void main(){ vDir = normalize(position); gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
      fragmentShader: /* glsl */`
        uniform vec3 uTop; uniform vec3 uHorizon; uniform vec3 uGlow; uniform vec3 uGlowDir; varying vec3 vDir;
        void main(){
          vec3 d = normalize(vDir);
          float h = clamp(d.y, 0.0, 1.0);
          vec3 c = mix(uHorizon, uTop, sqrt(h));
          vec3 flatDir = vec3(d.x, 0.0, d.z);
          flatDir /= max(length(flatDir), 1e-4);
          float g = pow(clamp(dot(flatDir, uGlowDir), 0.0, 1.0), 3.0) * pow(1.0 - h, 6.0);
          c += uGlow * g * 0.9;
          if (d.y < 0.0) c = uHorizon * 0.6;
          gl_FragColor = vec4(c, 1.0);
        }`,
    }));
    this.scene.add(sky);

    // Estrellas
    const count = this.options.quality === 'high' ? 2600 : 1400;
    const pos = new Float32Array(count * 3), col = new Float32Array(count * 3), size = new Float32Array(count);
    for (let i = 0; i < count; i++) {
      const theta = this.rand() * Math.PI * 2, y = 0.08 + Math.pow(this.rand(), 0.7) * 0.92;
      const r = Math.sqrt(1 - y * y);
      pos.set([Math.cos(theta) * r * 1300, y * 1300, Math.sin(theta) * r * 1300], i * 3);
      const tint = this.rand();
      col.set(tint > 0.85 ? [0.75, 0.82, 1] : tint > 0.7 ? [1, 0.9, 0.8] : [0.9, 0.92, 1], i * 3);
      size[i] = 1.2 + Math.pow(this.rand(), 3) * 3.2;
    }
    const stars = glowPoints(pos, col, size, { attenuate: false, twinkle: 0.5, speed: 2.2 });
    this.pointMaterials.push(stars.material as THREE.ShaderMaterial);
    this.scene.add(stars);

    // Luna con halo
    const moonTex = canvasTexture(256, 256, (ctx, w, h) => {
      const g = ctx.createRadialGradient(w / 2, h / 2, 0, w / 2, h / 2, w / 2);
      g.addColorStop(0, 'rgba(255,255,255,1)'); g.addColorStop(0.18, 'rgba(235,240,255,1)'); g.addColorStop(0.22, 'rgba(180,190,255,.35)'); g.addColorStop(1, 'rgba(120,110,255,0)');
      ctx.fillStyle = g; ctx.fillRect(0, 0, w, h);
    });
    const moon = new THREE.Sprite(new THREE.SpriteMaterial({ map: moonTex, blending: THREE.AdditiveBlending, depthWrite: false, fog: false, color: new THREE.Color(1.3, 1.3, 1.3) }));
    moon.position.set(-520, 520, -950);
    moon.scale.setScalar(260);
    this.scene.add(moon);

    // Reflectores barriendo el cielo
    const corners: Vec3[] = [[-44, 0.5, -54], [44, 0.5, -54], [-44, 0.5, 40], [44, 0.5, 40]];
    corners.forEach((corner, i) => {
      const pivot = new THREE.Object3D();
      pivot.position.set(...corner);
      const ray = beam(i % 2 ? C.cyan : C.violet, 260, 9, 0.085);
      ray.rotation.x = Math.PI; // apunta al cielo
      pivot.add(ray);
      this.scene.add(pivot);
      this.movers.push({ object: pivot, update: (t) => { pivot.rotation.z = Math.sin(t * 0.35 + i * 1.7) * 0.5; pivot.rotation.x = Math.cos(t * 0.27 + i) * 0.28; } });
    });
  }

  private buildMountains() {
    const seg = 420;
    const ridge = (a: number) => {
      const illimani = -Math.PI / 2 + 0.18; // detrás del escenario
      let h = 70 + 34 * Math.sin(a * 3 + 1.2) + 22 * Math.sin(a * 7 + 2.1) + 12 * Math.sin(a * 17 + 0.4) + 6 * Math.sin(a * 41);
      const peak = (center: number, height: number, width: number) => height * Math.exp(-Math.pow(Math.atan2(Math.sin(a - center), Math.cos(a - center)) / width, 2));
      h += peak(illimani, 175, 0.05) + peak(illimani + 0.07, 140, 0.04) + peak(illimani - 0.075, 128, 0.045) + peak(illimani, 60, 0.3);
      h += peak(Math.PI * 0.15, 120, 0.07) + peak(Math.PI * 0.85, 95, 0.09) + peak(Math.PI * 1.2, 110, 0.06);
      return h;
    };
    const positions: number[] = [], colors: number[] = [], index: number[] = [];
    const foot = new THREE.Color('#0d0c26'), rock = new THREE.Color('#2a2b60'), snow = new THREE.Color('#c3cbff'), back = new THREE.Color('#15143a');
    for (let i = 0; i <= seg; i++) {
      const a = (i / seg) * Math.PI * 2;
      const h = ridge(a);
      const cos = Math.cos(a), sin = Math.sin(a);
      positions.push(cos * 640, -4, sin * 640, cos * 800, h, sin * 800, cos * 960, h * 0.55, sin * 960);
      const top = rock.clone().lerp(snow, clamp01((h - 120) / 110));
      colors.push(foot.r, foot.g, foot.b, top.r, top.g, top.b, back.r, back.g, back.b);
      if (i < seg) {
        const b = i * 3;
        index.push(b, b + 3, b + 1, b + 1, b + 3, b + 4, b + 1, b + 4, b + 2, b + 2, b + 4, b + 5);
      }
    }
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
    geometry.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
    geometry.setIndex(index);
    const mountains = new THREE.Mesh(geometry, new THREE.MeshBasicMaterial({ vertexColors: true, fog: false, side: THREE.DoubleSide }));
    this.scene.add(mountains);
  }

  private buildCity() {
    const high = this.options.quality === 'high';
    // Edificios cercanos con ventanas encendidas
    const windows = canvasTexture(128, 256, (ctx, w, h) => {
      ctx.fillStyle = '#000'; ctx.fillRect(0, 0, w, h);
      for (let y = 6; y < h; y += 14) for (let x = 6; x < w; x += 14) {
        const r = Math.random();
        if (r < 0.42) { ctx.fillStyle = r < 0.1 ? '#9fc3ff' : r < 0.32 ? '#ffcf8a' : '#ffe9c4'; ctx.globalAlpha = 0.45 + Math.random() * 0.55; ctx.fillRect(x, y, 7, 8); }
      }
      ctx.globalAlpha = 1;
    });
    const box = new THREE.BoxGeometry(1, 1, 1);
    box.translate(0, 0.5, 0);
    const buildingMat = new THREE.MeshStandardMaterial({ color: '#0d1022', roughness: 0.9, emissive: '#ffffff', emissiveMap: windows, emissiveIntensity: 0.7 });
    const total = high ? 190 : 110;
    const buildings = new THREE.InstancedMesh(box, buildingMat, total);
    const { m, q, s, p } = this.tmp;
    const roofs: number[] = [];
    let placed = 0;
    for (let tries = 0; placed < total && tries < total * 12; tries++) {
      const a = this.rand() * Math.PI * 2, r = 96 + Math.pow(this.rand(), 0.8) * 180;
      const x = Math.cos(a) * r, z = Math.sin(a) * r;
      if (x > -54 && x < 54 && z > -64 && z < 50) continue; // recinto
      if (x > -48 && x < 60 && z > 36 && z < 104) continue; // plaza de llegada
      if (Math.abs(x) < 15 && z > 30) continue; // avenida
      if (z > 136 && z < 164) continue; // calle transversal
      const quiet = x > 10 && z > 40; // por aquí baja la cámara
      const height = quiet ? 4 + this.rand() * 6 : 5 + Math.pow(this.rand(), 2.6) * 34;
      const w = 7 + this.rand() * 12, d = 7 + this.rand() * 12;
      p.set(x, 0, z); q.setFromEuler(this.tmp.e.set(0, Math.round(this.rand() * 4) * (Math.PI / 2) + (this.rand() - 0.5) * 0.2, 0)); s.set(w, height, d);
      m.compose(p, q, s);
      buildings.setMatrixAt(placed++, m);
      if (height > 22) roofs.push(x, height + 1.2, z);
    }
    buildings.count = placed;
    this.scene.add(buildings);
    // Balizas rojas en techos altos
    if (roofs.length) {
      const n = roofs.length / 3;
      const beacons = glowPoints(new Float32Array(roofs), new Float32Array(Array.from({ length: n }, () => [1, 0.15, 0.12]).flat()), new Float32Array(n).fill(1.6), { twinkle: 0.95, speed: 3 });
      this.pointMaterials.push(beacons.material as THREE.ShaderMaterial);
      this.scene.add(beacons);
    }

    // Luces de la ciudad (por calles) hasta la cordillera
    const count = high ? 6500 : 3200;
    const pos = new Float32Array(count * 3), col = new Float32Array(count * 3), size = new Float32Array(count);
    const palette = [[1, 0.72, 0.4], [1, 0.86, 0.62], [1, 0.95, 0.85], [0.62, 0.76, 1], [1, 0.6, 0.35]];
    for (let i = 0; i < count; i++) {
      const a = this.rand() * Math.PI * 2, r = 190 + Math.pow(this.rand(), 0.9) * 420;
      let x = Math.cos(a) * r, z = Math.sin(a) * r;
      if (this.rand() < 0.7) { if (this.rand() < 0.5) x = Math.round(x / 16) * 16 + (this.rand() - 0.5) * 1.5; else z = Math.round(z / 16) * 16 + (this.rand() - 0.5) * 1.5; }
      pos.set([x, 0.6 + this.rand() * 2.5 + Math.max(0, (r - 450) * 0.12), z], i * 3);
      const c = palette[Math.floor(this.rand() * palette.length)];
      col.set(c, i * 3);
      size[i] = 1.1 + this.rand() * 1.8;
    }
    const city = glowPoints(pos, col, size, { twinkle: 0.25, speed: 1.2 });
    this.pointMaterials.push(city.material as THREE.ShaderMaterial);
    this.scene.add(city);

    // Autos en la calle transversal
    const cars = 26;
    const carPos = new Float32Array(cars * 2 * 3), carCol = new Float32Array(cars * 2 * 3), carSize = new Float32Array(cars * 2).fill(1.1);
    const data = Array.from({ length: cars }, (_, i) => ({ x: (this.rand() - 0.5) * 760, z: i % 2 ? 146 : 154, v: (i % 2 ? 1 : -1) * (11 + this.rand() * 7) }));
    data.forEach((car, i) => {
      const color = car.v < 0 ? [1, 0.95, 0.85] : [1, 0.12, 0.1];
      carCol.set([...color, ...color], i * 6);
    });
    const carPoints = glowPoints(carPos, carCol, carSize, { twinkle: 0 });
    this.pointMaterials.push(carPoints.material as THREE.ShaderMaterial);
    this.scene.add(carPoints);
    this.cars = { points: carPoints, data };
  }

  private updateCars(dt: number) {
    const attr = this.cars.points.geometry.getAttribute('position') as THREE.BufferAttribute;
    this.cars.data.forEach((car, i) => {
      car.x += car.v * dt;
      if (car.x > 380) car.x = -380; else if (car.x < -380) car.x = 380;
      attr.setXYZ(i * 2, car.x, 0.8, car.z - 0.7);
      attr.setXYZ(i * 2 + 1, car.x, 0.8, car.z + 0.7);
    });
    attr.needsUpdate = true;
  }

  /* ================================================================ Suelo y cerco */

  private buildGround() {
    const ground = new THREE.Mesh(new THREE.PlaneGeometry(2400, 2400), new THREE.MeshStandardMaterial({ color: '#06070f', roughness: 1 }));
    ground.rotation.x = -Math.PI / 2;
    this.scene.add(ground);

    const grid = canvasTexture(256, 256, (ctx, w, h) => {
      ctx.fillStyle = '#151933'; ctx.fillRect(0, 0, w, h);
      ctx.strokeStyle = 'rgba(124,92,252,.35)'; ctx.lineWidth = 2; ctx.strokeRect(0, 0, w, h);
      ctx.fillStyle = 'rgba(255,255,255,.03)'; for (let i = 0; i < 400; i++) ctx.fillRect(Math.random() * w, Math.random() * h, 2, 2);
    }, [22, 24]);
    const floor = new THREE.Mesh(new THREE.PlaneGeometry(88, 94), new THREE.MeshStandardMaterial({ map: grid, roughness: 0.32, metalness: 0.35, envMapIntensity: 1.4 }));
    floor.rotation.x = -Math.PI / 2;
    floor.position.set(0, 0.02, -7);
    this.scene.add(floor);

    const pavers = canvasTexture(256, 256, (ctx, w, h) => {
      ctx.fillStyle = '#1a1c2c'; ctx.fillRect(0, 0, w, h);
      ctx.strokeStyle = '#0d0e18'; ctx.lineWidth = 6;
      for (let i = 0; i <= 4; i++) { ctx.beginPath(); ctx.moveTo(0, i * 64); ctx.lineTo(w, i * 64); ctx.stroke(); ctx.beginPath(); ctx.moveTo(i * 64 + (i % 2) * 32, 0); ctx.lineTo(i * 64 + (i % 2) * 32, h); ctx.stroke(); }
    }, [28, 16]);
    const plaza = new THREE.Mesh(new THREE.PlaneGeometry(110, 62), new THREE.MeshStandardMaterial({ map: pavers, roughness: 0.55, metalness: 0.2 }));
    plaza.rotation.x = -Math.PI / 2;
    plaza.position.set(6, 0.015, 71);
    this.scene.add(plaza);

    const road = new THREE.Mesh(new THREE.PlaneGeometry(18, 260), new THREE.MeshStandardMaterial({ color: '#0f1019', roughness: 0.6, metalness: 0.2 }));
    road.rotation.x = -Math.PI / 2;
    road.position.set(0, 0.018, 230);
    this.scene.add(road);
    const cross = new THREE.Mesh(new THREE.PlaneGeometry(900, 18), road.material);
    cross.rotation.x = -Math.PI / 2;
    cross.position.set(0, 0.019, 150);
    this.scene.add(cross);

    // Guías luminosas en el piso (de la puerta hacia cada zona)
    const dash = canvasTexture(64, 256, (ctx, w, h) => { ctx.fillStyle = '#000'; ctx.fillRect(0, 0, w, h); ctx.fillStyle = '#fff'; ctx.fillRect(0, 0, w, h * 0.55); }, [1, 12]);
    const guide = (from: [number, number], to: [number, number], color: string) => {
      const dx = to[0] - from[0], dz = to[1] - from[1];
      const length = Math.hypot(dx, dz);
      const tex = dash.clone(); tex.repeat.set(1, length / 2.4); tex.needsUpdate = true;
      const mesh = new THREE.Mesh(new THREE.PlaneGeometry(0.22, length), new THREE.MeshBasicMaterial({ map: tex, color: new THREE.Color(color).multiplyScalar(1.2), transparent: true, blending: THREE.AdditiveBlending, depthWrite: false }));
      mesh.rotation.x = -Math.PI / 2;
      mesh.rotation.z = Math.atan2(dx, dz) + Math.PI;
      mesh.position.set((from[0] + to[0]) / 2, 0.05, (from[1] + to[1]) / 2);
      this.scene.add(mesh);
    };
    guide([0, 38], [0, -4], C.cyan);
    guide([0, 34], [-17, 27], C.violet);
    guide([0, 22], [21, 14], C.amber);
    guide([0, 14], [-27, 9], C.green);

    // Postes de luz en la avenida con su charco de luz
    const pool = canvasTexture(128, 128, (ctx, w, h) => { const g = ctx.createRadialGradient(w / 2, h / 2, 0, w / 2, h / 2, w / 2); g.addColorStop(0, 'rgba(255,214,160,.7)'); g.addColorStop(1, 'rgba(255,214,160,0)'); ctx.fillStyle = g; ctx.fillRect(0, 0, w, h); });
    const poolMat = new THREE.MeshBasicMaterial({ map: pool, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false });
    const poleMat = new THREE.MeshStandardMaterial({ color: '#1c2036', metalness: 0.6, roughness: 0.4 });
    const lampMat = glow('#ffd9a8', 3);
    const poleGeo = new THREE.CylinderGeometry(0.12, 0.16, 7, 8);
    const lampGeo = new THREE.BoxGeometry(1.2, 0.18, 0.4);
    const poolGeo = new THREE.PlaneGeometry(9, 9);
    for (let z = 50; z <= 210; z += 16) {
      for (const side of [-1, 1]) {
        const x = side * 10.5;
        const pole = new THREE.Mesh(poleGeo, poleMat); pole.position.set(x, 3.5, z); this.scene.add(pole);
        const lamp = new THREE.Mesh(lampGeo, lampMat); lamp.position.set(x - side * 0.5, 7, z); this.scene.add(lamp);
        const light = new THREE.Mesh(poolGeo, poolMat); light.rotation.x = -Math.PI / 2; light.position.set(x - side * 1.6, 0.04, z); this.scene.add(light);
      }
    }
  }

  private buildFence() {
    const posts: [number, number][] = [];
    const add = (x0: number, z0: number, x1: number, z1: number) => {
      const length = Math.hypot(x1 - x0, z1 - z0);
      const n = Math.max(1, Math.round(length / 4));
      for (let i = 0; i <= n; i++) posts.push([x0 + ((x1 - x0) * i) / n, z0 + ((z1 - z0) * i) / n]);
      const mid = new THREE.Vector3((x0 + x1) / 2, 0, (z0 + z1) / 2);
      const angle = Math.atan2(x1 - x0, z1 - z0);
      const rail = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.08, length), glow(C.violet, 2.2));
      rail.position.set(mid.x, 2.4, mid.z); rail.rotation.y = angle; this.scene.add(rail);
      const panel = new THREE.Mesh(new THREE.PlaneGeometry(length, 2.3), fenceMat);
      panel.position.set(mid.x, 1.2, mid.z); panel.rotation.y = angle + Math.PI / 2; this.scene.add(panel);
    };
    const mesh = canvasTexture(128, 128, (ctx, w, h) => {
      ctx.clearRect(0, 0, w, h); ctx.strokeStyle = 'rgba(160,170,220,.55)'; ctx.lineWidth = 3;
      for (let i = -w; i < w * 2; i += 24) { ctx.beginPath(); ctx.moveTo(i, 0); ctx.lineTo(i + h, h); ctx.stroke(); ctx.beginPath(); ctx.moveTo(i, h); ctx.lineTo(i + h, 0); ctx.stroke(); }
    }, [1, 1]);
    const fenceMat = new THREE.MeshStandardMaterial({ map: mesh, transparent: true, alphaTest: 0.2, side: THREE.DoubleSide, roughness: 0.6, metalness: 0.5, color: '#8890b8' });
    mesh.wrapS = mesh.wrapT = THREE.RepeatWrapping;
    mesh.repeat.set(40, 1);
    add(-44, 40, -12.5, 40); add(12.5, 40, 44, 40); add(44, 40, 44, -54); add(44, -54, -44, -54); add(-44, -54, -44, 40);
    const geo = new THREE.BoxGeometry(0.18, 2.5, 0.18); geo.translate(0, 1.25, 0);
    const inst = new THREE.InstancedMesh(geo, new THREE.MeshStandardMaterial({ color: '#2a3052', metalness: 0.6, roughness: 0.4 }), posts.length);
    posts.forEach(([x, z], i) => { this.tmp.m.makeTranslation(x, 0, z); inst.setMatrixAt(i, this.tmp.m); });
    this.scene.add(inst);
  }

  /* ================================================================ Zonas del sistema */

  private mat = {
    dark: new THREE.MeshStandardMaterial({ color: '#161a30', roughness: 0.65, metalness: 0.3 }),
    steel: new THREE.MeshStandardMaterial({ color: '#2b3254', roughness: 0.35, metalness: 0.75 }),
    black: new THREE.MeshStandardMaterial({ color: '#08090f', roughness: 0.55, metalness: 0.2 }),
    light: new THREE.MeshStandardMaterial({ color: '#d9ddea', roughness: 0.55, metalness: 0.1 }),
    wood: new THREE.MeshStandardMaterial({ color: '#7a4f30', roughness: 0.75 }),
  };

  private box(w: number, h: number, d: number, material: THREE.Material, x: number, y: number, z: number, parent: THREE.Object3D = this.scene) {
    const mesh = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), material);
    mesh.position.set(x, y, z);
    parent.add(mesh);
    return mesh;
  }

  private light(color: string, intensity: number, distance: number, x: number, y: number, z: number) {
    const light = new THREE.PointLight(color, intensity, distance, 2);
    light.position.set(x, y, z);
    this.scene.add(light);
    return light;
  }

  private buildGate() {
    const { dark, steel } = this.mat;
    const z = 40;
    this.box(2.4, 11.4, 2.4, dark, -11.2, 5.7, z);
    this.box(2.4, 11.4, 2.4, dark, 11.2, 5.7, z);
    this.box(25, 2.6, 2.4, dark, 0, 12.3, z);
    for (const side of [-1, 1]) {
      this.box(0.14, 10.8, 0.14, glow(C.cyan, 2.6), side * 9.96, 5.4, z + 1.25);
      this.box(0.14, 10.8, 0.14, glow(C.cyan, 2.6), side * 9.96, 5.4, z - 1.25);
      this.box(0.12, 11, 0.12, glow(C.violet, 2.2), side * 12.45, 5.6, z + 1.25);
    }
    this.box(20, 0.12, 0.12, glow(C.violet, 2.6), 0, 10.95, z + 1.25);
    const sign = neonSign('QPASS · ACCESO', C.cyan, 1.7, 2.4);
    sign.position.set(0, 12.35, z + 1.24);
    this.scene.add(sign);
    const eventSign = neonSign(this.options.eventName ?? 'QPASS LIVE', C.pink, 0.75, 2);
    eventSign.position.set(0, 13.9, z + 1.24);
    eventSign.scale.setScalar(Math.min(1, 18 / ((eventSign.geometry as THREE.PlaneGeometry).parameters.width)));
    this.scene.add(eventSign);
    // línea del umbral
    this.box(20, 0.03, 0.22, glow(C.cyan, 2), 0, 0.03, z);

    // carriles con escáner y torniquete
    for (let i = 0; i < 5; i++) {
      const x = -8.8 + i * 4.4;
      this.box(0.36, 1.05, 4.2, steel, x, 0.53, z + 0.4);
      this.box(0.38, 0.05, 4.22, glow(C.violet, 2), x, 1.08, z + 0.4);
    }
    this.walkers = { bodies: null as unknown as THREE.InstancedMesh, lanes: [] };
    LANE_X.forEach((x) => {
      this.box(0.42, 1.3, 0.42, this.mat.black, x - 1.55, 0.65, SCAN_Z + 0.1);
      const screen = new THREE.MeshBasicMaterial({ color: new THREE.Color(C.cyan).multiplyScalar(1.3) });
      const panel = new THREE.Mesh(new THREE.PlaneGeometry(0.36, 0.28), screen);
      panel.position.set(x - 1.55, 1.36, SCAN_Z + 0.33);
      panel.rotation.x = -0.5;
      this.scene.add(panel);
      const arms = new THREE.Group();
      arms.position.set(x - 1.6, 1.0, z + 0.2);
      for (let k = 0; k < 3; k++) {
        const arm = new THREE.Mesh(new THREE.CylinderGeometry(0.035, 0.035, 0.95, 8), steel);
        arm.rotation.z = Math.PI / 2;
        arm.position.x = 0.48;
        const holder = new THREE.Group();
        holder.rotation.y = (k / 3) * Math.PI * 2;
        holder.add(arm);
        arms.add(holder);
      }
      this.scene.add(arms);
      this.walkers.lanes.push({ x, walkers: [], screen, flash: 0, arms, spin: 0, spinTarget: 0 });
    });
    // anillos de escaneo (pool)
    for (let i = 0; i < 8; i++) {
      const ring = new THREE.Mesh(new THREE.RingGeometry(0.34, 0.44, 48), new THREE.MeshBasicMaterial({ color: new THREE.Color(C.green).multiplyScalar(1.7), transparent: true, opacity: 0, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide }));
      ring.rotation.x = -Math.PI / 2;
      ring.visible = false;
      this.scene.add(ring);
      this.rings.push({ mesh: ring, life: 0 });
    }
    this.light(C.cyan, 70, 26, 0, 9, z + 4);
  }

  private buildBoleteria() {
    const x = 19, z = 56;
    this.box(3.6, 2.8, 4.2, this.mat.dark, x, 1.4, z);
    this.box(4.6, 0.24, 5.2, this.mat.steel, x, 2.95, z + 0.3);
    const window = new THREE.Mesh(new THREE.PlaneGeometry(2.6, 1.1), glow('#9fe9ff', 0.75));
    window.position.set(x, 1.75, z + 2.11);
    this.scene.add(window);
    this.box(3.2, 0.1, 0.5, this.mat.light, x, 1.15, z + 2.3);
    const sign = neonSign('BOLETERÍA', C.cyan, 0.62, 2.4);
    sign.position.set(x, 3.45, z + 2.6);
    this.scene.add(sign);
    this.light(C.cyan, 34, 13, x, 3.6, z + 4);
    const ticket = makeTicket({ event: this.options.eventName ?? 'Neon Pulse', holder: 'Ana Rojas', day: 'Día 2', kind: 'Entrada', colorA: C.violet, colorB: C.pink }, { emissive: 0.9 });
    ticket.group.position.set(x, 7.4, z);
    ticket.group.scale.setScalar(1.25);
    this.scene.add(ticket.group);
    const halo = beam(C.violet, 6, 2.6, 0.12);
    halo.rotation.x = Math.PI;
    halo.position.set(x, 3.2, z);
    this.scene.add(halo);
    this.movers.push({ object: ticket.group, update: (t) => { ticket.group.rotation.y = 0.72 + Math.sin(t * 0.6) * 0.45; ticket.group.position.y = 7.4 + Math.sin(t * 1.1) * 0.25; ticket.group.rotation.z = Math.sin(t * 0.8) * 0.06; } });
  }

  private buildRecargas() {
    const x = -20.6, z = 26;
    this.box(3, 2.9, 6, new THREE.MeshStandardMaterial({ color: '#2a1a58', roughness: 0.6, metalness: 0.3 }), x - 0.8, 1.45, z);
    this.box(1.1, 1.12, 5.4, this.mat.dark, x + 1.25, 0.56, z);
    this.box(1.14, 0.06, 5.44, glow(C.pink, 2.4), x + 1.25, 1.14, z);
    this.box(4.4, 0.26, 6.8, this.mat.steel, x + 0.2, 3.05, z);
    this.box(0.08, 0.08, 6.8, glow(C.violet, 2.6), x + 2.42, 3.05, z);
    const sign = neonSign('RECARGAS', C.pink, 0.7, 2.4);
    sign.position.set(x + 2.45, 3.75, z);
    sign.rotation.y = Math.PI / 2;
    this.scene.add(sign);
    const pos = this.box(0.34, 0.12, 0.5, this.mat.black, x + 1.4, 1.2, z - 0.9);
    pos.rotation.z = 0.25;
    const posScreen = new THREE.Mesh(new THREE.PlaneGeometry(0.3, 0.2), glow(C.green, 1.6));
    posScreen.position.set(x + 1.42, 1.29, z - 0.9);
    posScreen.rotation.set(-Math.PI / 2, 0, 0);
    this.scene.add(posScreen);
    // Tablero de montos rápidos detrás del mostrador y bordes de neón en la caseta
    const board = canvasTexture(1024, 256, (ctx, w, h) => {
      const g = ctx.createLinearGradient(0, 0, w, 0);
      g.addColorStop(0, '#1b1240'); g.addColorStop(1, '#2b1660');
      ctx.fillStyle = g; ctx.fillRect(0, 0, w, h);
      ctx.fillStyle = '#c9b8ff'; ctx.font = `700 30px ${FONT}`; ctx.fillText('MONTOS RÁPIDOS', 40, 58);
      ['Bs 20', 'Bs 50', 'Bs 100', 'Bs 200'].forEach((label, i) => {
        const bx = 40 + i * 240;
        ctx.fillStyle = i === 2 ? '#f472b6' : 'rgba(255,255,255,.1)';
        ctx.beginPath(); ctx.roundRect(bx, 96, 210, 116, 26); ctx.fill();
        ctx.fillStyle = '#ffffff'; ctx.font = `800 54px ${FONT}`; ctx.textAlign = 'center'; ctx.fillText(label, bx + 105, 174); ctx.textAlign = 'left';
      });
    });
    const boardMesh = new THREE.Mesh(new THREE.PlaneGeometry(4.6, 1.15), new THREE.MeshBasicMaterial({ map: board, color: new THREE.Color(1.15, 1.15, 1.15) }));
    boardMesh.position.set(x + 0.72, 2.15, z);
    boardMesh.rotation.y = Math.PI / 2;
    this.scene.add(boardMesh);
    for (const dz of [-3, 3]) this.box(0.06, 2.9, 0.06, glow(C.pink, 2.2), x + 0.72, 1.45, z + dz);
    this.box(0.06, 0.06, 6, glow(C.cyan, 2), x + 0.72, 2.88, z);
    this.light(C.violet, 46, 15, x + 3, 3.4, z);
    const phone = makePhone('wallet', { title: this.options.eventName ?? 'Neon Pulse', balance: 350, color: C.violet });
    phone.group.position.set(x + 0.2, 6.6, z);
    phone.group.scale.setScalar(1.15);
    this.scene.add(phone.group);
    this.movers.push({ object: phone.group, update: (t) => { phone.group.rotation.y = 0.95 + Math.sin(t * 0.5) * 0.18; phone.group.position.y = 6.6 + Math.sin(t * 1.3) * 0.18; } });
    // monedas que suben en espiral del POS al teléfono
    const count = 14;
    const coinGeo = new THREE.CylinderGeometry(0.26, 0.26, 0.06, 28);
    coinGeo.rotateX(Math.PI / 2);
    const coins = new THREE.InstancedMesh(coinGeo, new THREE.MeshStandardMaterial({ color: '#f6c453', metalness: 0.9, roughness: 0.25, emissive: '#7a5200', emissiveIntensity: 0.9 }), count);
    this.scene.add(coins);
    this.coins = { mesh: coins, count };
  }

  private updateCoins(t: number) {
    const { m, q, s, p, e } = this.tmp;
    const start = new THREE.Vector3(-19.2, 1.4, 25.1), end = new THREE.Vector3(-20.4, 6.4, 26);
    for (let i = 0; i < this.coins.count; i++) {
      const u = (t * 0.22 + i / this.coins.count) % 1;
      const r = Math.sin(u * Math.PI) * 1.1;
      const a = u * Math.PI * 4 + i;
      p.lerpVectors(start, end, u).add(this.tmp.v.set(Math.cos(a) * r, 0, Math.sin(a) * r));
      q.setFromEuler(e.set(t * 2 + i, t * 3 + i, 0));
      const k = (1 - smoother(clamp01((u - 0.82) / 0.18))) * smoother(clamp01(u / 0.08));
      s.setScalar(k);
      m.compose(p, q, s);
      this.coins.mesh.setMatrixAt(i, m);
    }
    this.coins.mesh.instanceMatrix.needsUpdate = true;
  }

  private buildTiendas() {
    const trucks = [
      { z: 24, color: '#6d3df5', accent: C.cyan, name: 'Café Yungas' },
      { z: 12, color: '#e0457b', accent: C.amber, name: 'Food Truck Norte' },
      { z: 0, color: '#0f9e8a', accent: C.pink, name: 'Barra Andina' },
    ];
    const tyre = new THREE.CylinderGeometry(0.46, 0.46, 0.32, 20); tyre.rotateZ(Math.PI / 2);
    const menu = canvasTexture(256, 160, (ctx, w, h) => {
      ctx.fillStyle = '#0b0d18'; ctx.fillRect(0, 0, w, h);
      ctx.fillStyle = '#fff'; ctx.font = `800 22px ${FONT}`; ctx.fillText('MENÚ · pts', 16, 30);
      [['Hamburguesa', '45'], ['Cerveza', '25'], ['Salteña', '15'], ['Café', '12']].forEach(([a, b], i) => { ctx.font = `600 19px ${FONT}`; ctx.fillStyle = '#cfd3e6'; ctx.fillText(a, 16, 62 + i * 25); ctx.fillStyle = '#f6b445'; ctx.textAlign = 'right'; ctx.fillText(b, w - 16, 62 + i * 25); ctx.textAlign = 'left'; });
    });
    for (const truck of trucks) {
      const x = 26, z = truck.z;
      const paint = new THREE.MeshStandardMaterial({ color: truck.color, roughness: 0.35, metalness: 0.4 });
      const body = new THREE.Mesh(new RoundedBoxGeometry(3.1, 3.1, 7, 3, 0.32), paint);
      body.position.set(x, 2.05, z);
      this.scene.add(body);
      const cab = new THREE.Mesh(new RoundedBoxGeometry(2.9, 2.2, 1.9, 3, 0.3), paint);
      cab.position.set(x, 1.6, z - 4.3);
      this.scene.add(cab);
      const windshield = new THREE.Mesh(new THREE.PlaneGeometry(2.4, 0.9), new THREE.MeshStandardMaterial({ color: '#0a1230', metalness: 0.9, roughness: 0.1 }));
      windshield.position.set(x, 2.1, z - 5.26); windshield.rotation.y = Math.PI;
      this.scene.add(windshield);
      for (const [dx, dz] of [[-1.45, -4.2], [1.45, -4.2], [-1.45, 2.4], [1.45, 2.4]]) { const w = new THREE.Mesh(tyre, this.mat.black); w.position.set(x + dx, 0.46, z + dz); this.scene.add(w); }
      const inside = new THREE.Mesh(new THREE.PlaneGeometry(4.4, 1.35), glow('#ffcf8a', 0.9));
      inside.position.set(x - 1.56, 2.35, z); inside.rotation.y = -Math.PI / 2;
      this.scene.add(inside);
      this.box(0.6, 0.08, 4.6, this.mat.light, x - 1.85, 1.68, z);
      const stripes = canvasTexture(256, 64, (ctx, w, h) => { for (let i = 0; i < 8; i++) { ctx.fillStyle = i % 2 ? '#ffffff' : truck.accent; ctx.fillRect(i * (w / 8), 0, w / 8, h); } });
      const awning = new THREE.Mesh(new THREE.BoxGeometry(1.3, 0.05, 4.9), new THREE.MeshStandardMaterial({ map: stripes, roughness: 0.7 }));
      awning.position.set(x - 2.05, 3.2, z); awning.rotation.z = 0.38;
      this.scene.add(awning);
      const board = new THREE.Mesh(new THREE.PlaneGeometry(1.25, 0.8), new THREE.MeshBasicMaterial({ map: menu, color: new THREE.Color(1.3, 1.3, 1.3) }));
      board.position.set(x - 1.57, 2.5, z + 2.95); board.rotation.y = -Math.PI / 2;
      this.scene.add(board);
      const sign = neonSign(truck.name, truck.accent, 0.62, 2.3);
      sign.position.set(x - 0.4, 4.05, z); sign.rotation.y = -Math.PI / 2;
      this.scene.add(sign);
      // productos en el mostrador
      for (let k = 0; k < 5; k++) {
        const item = new THREE.Mesh(k % 2 ? new THREE.CylinderGeometry(0.12, 0.1, 0.3, 12) : new THREE.BoxGeometry(0.26, 0.2, 0.26), new THREE.MeshStandardMaterial({ color: [truck.accent, '#ffffff', '#f6b445', '#2fd28f', '#f472b6'][k], roughness: 0.5, emissive: [truck.accent, '#ffffff', '#f6b445', '#2fd28f', '#f472b6'][k], emissiveIntensity: 0.15 }));
        item.position.set(x - 1.85, 1.86, z - 1.8 + k * 0.9);
        this.scene.add(item);
      }
      this.light('#ffc98a', 9, 10, x - 3.2, 3, z);
    }
  }

  private buildStage() {
    const { dark, steel, black } = this.mat;
    const z = -42;
    this.box(32, 1.6, 12, dark, 0, 0.8, z);
    this.box(32, 0.08, 0.08, glow(C.cyan, 2.6), 0, 1.62, z + 6.02);
    // pantalla LED con el nombre del evento
    const textTex = canvasTexture(1024, 440, (ctx, w, h) => {
      const name = (this.options.eventName ?? 'QPASS LIVE').toUpperCase();
      let size = 150;
      do { ctx.font = `800 ${size}px ${FONT}`; size -= 4; } while (ctx.measureText(name).width > w * 0.86 && size > 40);
      ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.fillStyle = '#fff';
      const words = name.split(' ');
      if (ctx.measureText(name).width > w * 0.86 || words.length > 2) {
        const half = Math.ceil(words.length / 2);
        ctx.font = `800 ${Math.min(150, size + 30)}px ${FONT}`;
        ctx.fillText(words.slice(0, half).join(' '), w / 2, h * 0.36);
        ctx.fillText(words.slice(half).join(' '), w / 2, h * 0.68);
      } else ctx.fillText(name, w / 2, h / 2);
    });
    const led = (w: number, h: number, a: string, b: string, text: THREE.Texture | null, seed: number) => {
      const uniforms = { uTime: { value: 0 }, uA: { value: new THREE.Color(a) }, uB: { value: new THREE.Color(b) }, uText: { value: text }, uHasText: { value: text ? 1 : 0 }, uSeed: { value: seed } };
      this.timeUniforms.push(uniforms.uTime);
      return new THREE.Mesh(new THREE.PlaneGeometry(w, h), new THREE.ShaderMaterial({
        uniforms,
        vertexShader: 'varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
        fragmentShader: /* glsl */`
          uniform float uTime; uniform float uHasText; uniform float uSeed; uniform vec3 uA; uniform vec3 uB; uniform sampler2D uText; varying vec2 vUv;
          void main(){
            vec2 grid = vec2(96.0, 40.0);
            vec2 cell = floor(vUv * grid); vec2 f = fract(vUv * grid);
            float dotMask = 1.0 - smoothstep(0.3, 0.55, length(f - 0.5));
            float h = 0.25 + 0.2 * sin(uTime * 2.6 + cell.x * 0.35 + uSeed) + 0.16 * sin(uTime * 4.3 + cell.x * 1.1 + uSeed * 2.0) + 0.1 * sin(uTime * 7.0 + cell.x * 0.17);
            float eq = step(cell.y / grid.y, h);
            float wave = 0.5 + 0.5 * sin(vUv.x * 8.0 + uTime * 1.3 + uSeed) * sin(vUv.y * 5.0 - uTime * 0.8);
            vec3 base = mix(uA, uB, clamp(vUv.x + 0.3 * sin(uTime * 0.5 + vUv.y * 3.0), 0.0, 1.0));
            vec3 c = base * (0.14 + 0.38 * wave) + base * eq * 0.85;
            if (uHasText > 0.5) { float t = texture2D(uText, vUv).a; float pulse = 0.85 + 0.15 * sin(uTime * 4.0); c = mix(c, vec3(1.35) * pulse, t * 0.95); }
            gl_FragColor = vec4(max(c * dotMask * 0.78, vec3(0.0)), 1.0);
          }`,
      }));
    };
    const wall = led(26, 11, C.violet, C.cyan, textTex, 0);
    wall.position.set(0, 7.7, z - 5.3);
    this.scene.add(wall);
    for (const side of [-1, 1]) {
      const screen = led(5, 8.5, C.pink, C.violet, null, side * 3);
      screen.position.set(side * 18.4, 6.4, z - 3); screen.rotation.y = -side * 0.35;
      this.scene.add(screen);
      this.box(2.6, 4.2, 2.3, black, side * 13.8, 3.7, z + 4.4);
      for (const y of [2.8, 4.6]) {
        const ring = new THREE.Mesh(new THREE.TorusGeometry(0.62, 0.05, 8, 32), glow(C.cyan, 1.8));
        ring.position.set(side * 13.8, y, z + 5.56); this.scene.add(ring);
      }
      this.box(1.6, 5, 1.4, black, side * 12.6, 10.6, z + 4.8);
    }
    // estructura (truss)
    for (const [x, dz] of [[-16, 5.6], [16, 5.6], [-16, -5.6], [16, -5.6]]) this.box(0.6, 15.4, 0.6, steel, x, 7.7, z + dz);
    for (const dz of [5.6, -5.6]) this.box(32.6, 0.6, 0.6, steel, 0, 15.3, z + dz);
    for (const x of [-16, 16]) this.box(0.6, 0.6, 11.8, steel, x, 15.3, z);
    // cabina DJ
    this.box(5.2, 1.3, 1.6, dark, 0, 2.25, z + 2.2);
    this.box(5.24, 0.08, 1.64, glow(C.pink, 2.6), 0, 2.94, z + 2.2);
    // cabezas móviles
    const colors = [C.pink, C.cyan, C.violet, C.cyan, C.pink, C.violet, C.cyan, C.pink];
    colors.forEach((color, i) => {
      const pivot = new THREE.Object3D();
      pivot.position.set(-14 + i * 4, 14.9, z + 5.4);
      const ray = beam(color, 30, 2.4, 0.19);
      pivot.add(ray);
      const head = new THREE.Mesh(new THREE.SphereGeometry(0.32, 12, 8), glow(color, 3));
      pivot.add(head);
      this.scene.add(pivot);
      this.movers.push({ object: pivot, update: (t) => { pivot.rotation.x = -0.55 + 0.38 * Math.sin(t * 0.9 + i * 0.7); pivot.rotation.z = 0.55 * Math.sin(t * 0.63 + i * 1.3); } });
    });
    // láseres
    for (let i = 0; i < 6; i++) {
      const pivot = new THREE.Object3D();
      pivot.position.set(-5 + i * 2, 13, z - 4);
      const laser = new THREE.Mesh(new THREE.BoxGeometry(0.05, 0.05, 90), new THREE.MeshBasicMaterial({ color: new THREE.Color(i % 2 ? C.green : C.cyan).multiplyScalar(1.1), transparent: true, opacity: 0.26, blending: THREE.AdditiveBlending, depthWrite: false }));
      laser.position.z = 45;
      pivot.add(laser);
      this.scene.add(pivot);
      this.movers.push({ object: pivot, update: (t) => { pivot.rotation.y = Math.sin(t * 0.8 + i) * 0.55; pivot.rotation.x = -0.12 - 0.12 * Math.sin(t * 1.1 + i * 2); laser.visible = Math.sin(t * 0.5) > -0.4; } });
    }
    this.light(C.pink, 105, 44, -9, 11, z + 9);
    this.light(C.cyan, 105, 44, 9, 11, z + 9);
  }

  private shell(x: number, z: number, length: number, depth: number, height: number, color: string, openFront = true) {
    const corrugated = canvasTexture(64, 64, (ctx, w, h) => { ctx.fillStyle = color; ctx.fillRect(0, 0, w, h); ctx.fillStyle = 'rgba(0,0,0,.25)'; for (let i = 0; i < w; i += 8) ctx.fillRect(i, 0, 3, h); }, [length * 1.6, 1]);
    const metal = new THREE.MeshStandardMaterial({ map: corrugated, roughness: 0.5, metalness: 0.55 });
    const inner = new THREE.MeshStandardMaterial({ color: '#cfd2de', roughness: 0.8 });
    const group = new THREE.Group();
    group.position.set(x, 0, z);
    this.box(0.14, height, length, metal, -depth / 2, height / 2, 0, group);
    this.box(depth + 0.2, 0.16, length + 0.2, metal, 0, height, 0, group);
    this.box(depth, 0.14, length, this.mat.dark, 0, 0.07, 0, group);
    this.box(depth, height, 0.14, metal, 0, height / 2, length / 2, group);
    this.box(depth, height, 0.14, metal, 0, height / 2, -length / 2, group);
    this.box(0.04, height - 0.2, length - 0.2, inner, -depth / 2 + 0.1, height / 2, 0, group);
    if (!openFront) this.box(0.14, height, length, metal, depth / 2, height / 2, 0, group);
    this.scene.add(group);
    return group;
  }

  private buildCaja() {
    const x = -31, z = 8;
    const group = this.shell(x, z, 9, 3.6, 3, '#1f4c8f');
    this.box(0.18, 1.1, 9, this.mat.dark, 1.8, 0.55, 0, group);
    this.box(0.7, 0.07, 9, this.mat.light, 1.75, 1.13, 0, group);
    // caja fuerte
    this.box(1.1, 1.4, 1.0, new THREE.MeshStandardMaterial({ color: '#3a4160', metalness: 0.85, roughness: 0.3 }), -1.0, 0.85, -2.4, group);
    const wheel = new THREE.Mesh(new THREE.TorusGeometry(0.26, 0.035, 8, 24), new THREE.MeshStandardMaterial({ color: '#d7dbea', metalness: 1, roughness: 0.2 }));
    wheel.position.set(-0.43, 0.9, -2.4); wheel.rotation.y = Math.PI / 2;
    group.add(wheel);
    this.movers.push({ object: wheel, update: (t) => { wheel.rotation.x = Math.sin(t * 0.7) * 0.6; } });
    // registradora y billetes
    this.box(0.6, 0.35, 0.55, this.mat.black, 1.4, 1.35, 1.6, group);
    const regScreen = new THREE.Mesh(new THREE.PlaneGeometry(0.42, 0.2), glow(C.green, 1.6));
    regScreen.position.set(1.71, 1.42, 1.6); regScreen.rotation.y = Math.PI / 2;
    group.add(regScreen);
    for (let i = 0; i < 6; i++) this.box(0.34, 0.06 + (i % 3) * 0.05, 0.18, new THREE.MeshStandardMaterial({ color: i % 2 ? '#2fae74' : '#6ad39c', roughness: 0.7 }), 1.5, 1.2 + (i % 3) * 0.03, -0.6 + i * 0.36, group);
    const sign = neonSign('CAJA', C.green, 0.95, 2.4);
    sign.position.set(x + 1.92, 3.75, z); sign.rotation.y = Math.PI / 2;
    this.scene.add(sign);
    // Pantalla de arqueo en la pared del fondo: el esperado lo calcula el sistema y se compara con lo declarado.
    const arqueo = canvasTexture(1024, 460, (ctx, w, h) => {
      ctx.fillStyle = '#081a14'; ctx.fillRect(0, 0, w, h);
      ctx.fillStyle = '#2fd28f'; ctx.fillRect(0, 0, w, 10);
      ctx.fillStyle = '#9fe8c8'; ctx.font = `700 30px ${FONT}`; ctx.fillText('CIERRE DE CAJA · TURNO NOCHE', 44, 70);
      [['Fondo inicial', 'Bs 500'], ['Esperado (sistema)', 'Bs 4.820'], ['Declarado', 'Bs 4.820']].forEach(([k, v], i) => {
        const y = 150 + i * 72;
        ctx.fillStyle = '#b8c9c1'; ctx.font = `600 34px ${FONT}`; ctx.fillText(k, 44, y);
        ctx.fillStyle = '#ffffff'; ctx.font = `800 38px ${FONT}`; ctx.textAlign = 'right'; ctx.fillText(v, w - 44, y); ctx.textAlign = 'left';
      });
      ctx.fillStyle = 'rgba(47,210,143,.18)'; ctx.beginPath(); ctx.roundRect(36, 360, w - 72, 74, 20); ctx.fill();
      ctx.fillStyle = '#5ff0b0'; ctx.font = `800 36px ${FONT}`; ctx.fillText('✓ Diferencia Bs 0 · Cuadra', 64, 410);
    });
    const arqueoMesh = new THREE.Mesh(new THREE.PlaneGeometry(3.4, 1.53), new THREE.MeshBasicMaterial({ map: arqueo, color: new THREE.Color(1.1, 1.1, 1.1) }));
    arqueoMesh.position.set(-1.68, 2.05, 1.6); arqueoMesh.rotation.y = Math.PI / 2;
    group.add(arqueoMesh);
    // Marco de neón en la abertura del contenedor
    this.box(0.06, 0.06, 9, glow(C.green, 2.2), 1.84, 2.95, 0, group);
    for (const dz of [-4.5, 4.5]) this.box(0.06, 2.9, 0.06, glow(C.green, 2.2), 1.84, 1.45, dz, group);
    this.light('#ffe3b5', 26, 9, x + 0.6, 2.5, z);
    this.light(C.green, 14, 8, x + 3.2, 1.6, z);
  }

  private buildOficina() {
    const x = -31.5, z = -20.4;
    const group = this.shell(x, z, 10, 4, 3.1, '#3b2a78');
    const glass = new THREE.Mesh(new THREE.PlaneGeometry(10, 3), new THREE.MeshStandardMaterial({ color: '#9fd8ff', transparent: true, opacity: 0.1, metalness: 0.9, roughness: 0.05, depthWrite: false }));
    glass.position.set(2.0, 1.55, 0); glass.rotation.y = Math.PI / 2;
    group.add(glass);
    this.box(0.06, 0.06, 10, glow(C.violet, 2.4), 2.02, 3.08, 0, group);
    // escritorio con monitores
    this.box(1.1, 0.08, 4, this.mat.wood, -0.7, 1.0, 0, group);
    for (const dz of [-1.8, 1.8]) this.box(1.0, 1.0, 0.08, this.mat.dark, -0.7, 0.5, dz, group);
    const dash = canvasTexture(512, 300, (ctx, w, h) => {
      ctx.fillStyle = '#0b1026'; ctx.fillRect(0, 0, w, h);
      ctx.fillStyle = '#7c5cfc'; ctx.fillRect(0, 0, w, 6);
      ctx.fillStyle = '#fff'; ctx.font = `800 30px ${FONT}`; ctx.fillText('QPass · Control', 22, 46);
      for (let i = 0; i < 10; i++) { const bh = 40 + ((i * 37) % 120); ctx.fillStyle = i % 3 ? '#22d3ee' : '#7c5cfc'; ctx.fillRect(24 + i * 30, h - 30 - bh, 18, bh); }
      ctx.strokeStyle = '#2fd28f'; ctx.lineWidth = 4; ctx.beginPath();
      for (let i = 0; i <= 10; i++) { const px = 330 + i * 16, py = 200 - Math.sin(i * 0.8) * 40 - i * 6; if (i) ctx.lineTo(px, py); else ctx.moveTo(px, py); }
      ctx.stroke();
      ctx.fillStyle = '#a5adc8'; ctx.font = `600 20px ${FONT}`; ctx.fillText('Liquidaciones · Auditoría', 22, 80);
    });
    const monitorMat = new THREE.MeshBasicMaterial({ map: dash, color: new THREE.Color(1.25, 1.25, 1.25) });
    [-1.25, 0, 1.25].forEach((dz, i) => {
      const screen = new THREE.Mesh(new THREE.PlaneGeometry(1.05, 0.62), monitorMat);
      screen.position.set(-1.0, 1.52, dz); screen.rotation.y = Math.PI / 2 - (i - 1) * 0.25;
      group.add(screen);
      this.box(0.06, 0.66, 1.1, this.mat.black, -1.05, 1.52, dz, group).rotation.y = -(i - 1) * 0.25;
    });
    const wallScreen = new THREE.Mesh(new THREE.PlaneGeometry(3.4, 1.8), monitorMat);
    wallScreen.position.set(-1.8, 1.9, -3.1); wallScreen.rotation.y = Math.PI / 2;
    group.add(wallScreen);
    const plantPot = new THREE.Mesh(new THREE.CylinderGeometry(0.25, 0.2, 0.5, 12), this.mat.light);
    plantPot.position.set(1.2, 0.35, 4.2); group.add(plantPot);
    const plant = new THREE.Mesh(new THREE.IcosahedronGeometry(0.5, 0), new THREE.MeshStandardMaterial({ color: '#2f8f5a', roughness: 0.8, flatShading: true }));
    plant.position.set(1.2, 0.95, 4.2); group.add(plant);
    // segundo piso con ventanas encendidas
    const upper = this.shell(x - 0.4, z + 0.4, 8, 3.4, 2.8, '#2b2350', false);
    upper.position.y = 3.25;
    const win = canvasTexture(256, 64, (ctx, w, h) => { ctx.fillStyle = '#000'; ctx.fillRect(0, 0, w, h); for (let i = 0; i < 4; i++) { ctx.fillStyle = i === 2 ? '#2a2f55' : '#ffd8a0'; ctx.fillRect(12 + i * 62, 14, 46, 36); } });
    const winMesh = new THREE.Mesh(new THREE.PlaneGeometry(7, 1.6), new THREE.MeshBasicMaterial({ map: win, color: new THREE.Color(0.75, 0.75, 0.75) }));
    winMesh.position.set(x - 0.4 + 1.79, 4.75, z + 0.4); winMesh.rotation.y = Math.PI / 2;
    this.scene.add(winMesh);
    for (let i = 0; i < 9; i++) this.box(1.2, 0.18, 0.5, this.mat.steel, x + 2.6, 0.2 + i * 0.36, z - 5.6 + i * 0.3);
    const sign = neonSign('CONTROL', C.violet, 0.66, 2.6);
    sign.position.set(x + 1.6, 6.5, z + 0.4); sign.rotation.y = Math.PI / 2;
    this.scene.add(sign);
    this.light('#cfe0ff', 22, 9, x + 0.8, 2.6, z);
  }

  private buildFestoons() {
    const positions: number[] = [], colors: number[] = [], sizes: number[] = [];
    const poleGeo = new THREE.CylinderGeometry(0.1, 0.12, 9.6, 8);
    const poleMat = this.mat.steel;
    const rows = [32, 22, 12];
    for (const z of rows) for (const x of [-14, 14]) { const pole = new THREE.Mesh(poleGeo, poleMat); pole.position.set(x, 4.8, z); this.scene.add(pole); }
    const string = (a: THREE.Vector3, b: THREE.Vector3) => {
      const n = 30;
      for (let i = 0; i <= n; i++) {
        const t = i / n;
        const p = a.clone().lerp(b, t);
        p.y -= Math.sin(t * Math.PI) * 0.9;
        positions.push(p.x, p.y, p.z);
        const warm = i % 4 === 0 ? [1, 0.55, 0.85] : [1, 0.78, 0.45];
        colors.push(...warm);
        sizes.push(0.34);
      }
    };
    rows.forEach((z, i) => {
      string(new THREE.Vector3(-14, 9.5, z), new THREE.Vector3(14, 9.5, z));
      if (i < rows.length - 1) {
        string(new THREE.Vector3(-14, 9.5, z), new THREE.Vector3(14, 9.5, rows[i + 1]));
        string(new THREE.Vector3(14, 9.5, z), new THREE.Vector3(-14, 9.5, rows[i + 1]));
      }
    });
    const bulbs = glowPoints(new Float32Array(positions), new Float32Array(colors), new Float32Array(sizes), { twinkle: 0.18, speed: 2.4 });
    this.pointMaterials.push(bulbs.material as THREE.ShaderMaterial);
    this.scene.add(bulbs);
  }

  /* ================================================================ Personas */

  /**
   * Figura humana low-poly en cuatro piezas que comparten la misma matriz por instancia:
   * ropa (torso y mangas), pantalón (cadera y piernas), piel (cuello, cabeza y manos) y oscuros (cabello y zapatos).
   * El frente de la figura mira hacia +Z local.
   */
  private personParts(pose: Pose) {
    const key = `${pose.left}-${pose.right}`;
    const cached = this.personCache.get(key);
    if (cached) return cached;
    const put = (g: THREE.BufferGeometry, x: number, y: number, z = 0, opts: { s?: Vec3; rx?: number; rz?: number } = {}) => {
      if (opts.s) g.scale(...opts.s);
      if (opts.rx) g.rotateX(opts.rx);
      if (opts.rz) g.rotateZ(opts.rz);
      return g.translate(x, y, z);
    };
    const capsule = (r: number, length: number) => new THREE.CapsuleGeometry(r, length, 2, 8);
    const sleeves: THREE.BufferGeometry[] = [], hands: THREE.BufferGeometry[] = [];
    for (const side of [-1, 1]) {
      const up = (side < 0 ? pose.left : pose.right) === 'up';
      const open = up ? 0.38 : 0.07; // apertura del brazo respecto de la vertical
      const shoulder = new THREE.Vector2(side * 0.235, 1.42);
      const dir = new THREE.Vector2(side * Math.sin(open), (up ? 1 : -1) * Math.cos(open));
      const length = 0.46;
      const center = shoulder.clone().addScaledVector(dir, length / 2 + 0.03);
      const hand = shoulder.clone().addScaledVector(dir, length + 0.1);
      sleeves.push(put(capsule(0.056, length), center.x, center.y, 0, { rz: Math.atan2(-dir.x, dir.y) }));
      hands.push(put(new THREE.SphereGeometry(0.052, 6, 5), hand.x, hand.y));
    }
    const headShape: Vec3 = [0.9, 1.08, 0.98];
    const parts = {
      clothes: mergeGeometries([put(capsule(0.16, 0.4), 0, 1.13, 0, { s: [1.3, 1, 0.72] }), ...sleeves])!,
      pants: mergeGeometries([
        put(capsule(0.14, 0.06), 0, 0.86, 0, { s: [1.28, 1, 0.78] }),
        put(capsule(0.088, 0.64), -0.098, 0.43), put(capsule(0.088, 0.64), 0.098, 0.43),
      ])!,
      skin: mergeGeometries([
        put(new THREE.CylinderGeometry(0.05, 0.058, 0.13, 7), 0, 1.52),
        put(new THREE.SphereGeometry(0.112, 10, 8), 0, 1.655, 0.005, { s: headShape }),
        ...hands,
      ])!,
      dark: mergeGeometries([
        put(new THREE.SphereGeometry(0.121, 10, 6, 0, Math.PI * 2, 0, 1.72), 0, 1.668, -0.004, { s: headShape, rx: -0.5 }),
        put(new THREE.BoxGeometry(0.11, 0.07, 0.24), -0.098, 0.035, 0.04), put(new THREE.BoxGeometry(0.11, 0.07, 0.24), 0.098, 0.035, 0.04),
      ])!,
    };
    this.personCache.set(key, parts);
    return parts;
  }

  /** Crea `count` personas con colores variados. Devuelve la malla principal: las demás piezas comparten su matriz. */
  private makePeople(count: number, pose: Pose = { left: 'down', right: 'down' }) {
    const parts = this.personParts(pose);
    const mats = this.personMats ??= {
      cloth: new THREE.MeshStandardMaterial({ roughness: 0.82, metalness: 0.02 }),
      skin: new THREE.MeshStandardMaterial({ roughness: 0.55 }),
      dark: new THREE.MeshStandardMaterial({ roughness: 0.9 }),
    };
    const tops = ['#1d2240', '#2a2f55', '#3b2a78', '#5b4bc4', '#1f7a8c', '#b2477e', '#e6e6ee', '#141625', '#2b8a5e', '#c98a2e', '#40456e', '#8c2f39', '#f1efe6', '#2d3436'];
    const bottoms = ['#1f2a44', '#26324f', '#141625', '#2b2b2b', '#3a3f4b', '#4a5a78', '#c8b79a', '#20283a'];
    const skins = ['#8d5a3b', '#a8714a', '#c48d65', '#6e4529', '#d7a47c', '#b98058'];
    const hair = ['#1a1310', '#0e0b0a', '#2b1c14', '#3b2618', '#14110f', '#5a3a22'];
    const color = new THREE.Color();
    const clothes = new THREE.InstancedMesh(parts.clothes, mats.cloth, count);
    const pants = new THREE.InstancedMesh(parts.pants, mats.cloth, count);
    const skin = new THREE.InstancedMesh(parts.skin, mats.skin, count);
    const dark = new THREE.InstancedMesh(parts.dark, mats.dark, count);
    for (const mesh of [pants, skin, dark]) mesh.instanceMatrix = clothes.instanceMatrix; // una sola actualización por cuadro
    const pickFrom = (list: string[]) => color.set(list[Math.floor(this.rand() * list.length)]);
    for (let i = 0; i < count; i++) {
      clothes.setColorAt(i, pickFrom(tops));
      pants.setColorAt(i, pickFrom(bottoms));
      skin.setColorAt(i, pickFrom(skins));
      dark.setColorAt(i, pickFrom(hair));
    }
    for (const mesh of [clothes, pants, skin, dark]) { mesh.frustumCulled = false; this.scene.add(mesh); }
    return clothes;
  }

  private buildPeople() {
    const high = this.options.quality === 'high';
    const { m, q, s, p, v } = this.tmp;

    // Público frente al escenario: la mayoría baila con los brazos abajo, otros levantan uno o los dos.
    const poses: Pose[] = [{ left: 'down', right: 'down' }, { left: 'down', right: 'up' }, { left: 'up', right: 'up' }];
    const crowdCount = high ? 720 : 360;
    const base: CrowdMember[] = [];
    const counts = [0, 0, 0];
    for (let i = 0; i < crowdCount; i++) {
      const z = -33 + Math.pow(this.rand(), 1.35) * 26;
      const spread = 19 - (z + 33) * 0.12;
      const x = (this.rand() * 2 - 1) * spread;
      const yaw = Math.atan2(-x * 0.4, -42 - z) + (this.rand() - 0.5) * 0.4; // mira hacia el escenario
      const r = this.rand();
      const group = r < 0.6 ? 0 : r < 0.82 ? 1 : 2;
      base.push({ x, z, s: 0.9 + this.rand() * 0.2, q: new THREE.Quaternion().setFromEuler(new THREE.Euler(0, yaw, 0)), jump: group === 1 ? 0.05 : this.rand() < 0.45 ? 0.24 : 0.06, phase: this.rand() * Math.PI * 2, group, index: counts[group]++ });
    }
    this.crowd = { groups: poses.map((pose, g) => this.makePeople(counts[g], pose)), base };
    // Pantallas de teléfono en las manos levantadas
    const filming = base.filter(b => b.group === 1);
    const fp = new Float32Array(filming.length * 3), fc = new Float32Array(filming.length * 3), fs = new Float32Array(filming.length);
    filming.forEach((b, i) => {
      v.set(0.45, 2.0, 0.04).multiplyScalar(b.s).applyQuaternion(b.q);
      fp.set([b.x + v.x, v.y, b.z + v.z], i * 3);
      fc.set(this.rand() < 0.7 ? [0.85, 0.85, 0.85] : [0.45, 0.75, 0.9], i * 3);
      fs[i] = 0.16;
    });
    const phoneLights = glowPoints(fp, fc, fs, { twinkle: 0.6, speed: 2.4 });
    this.pointMaterials.push(phoneLights.material as THREE.ShaderMaterial);
    this.scene.add(phoneLights);

    // Fila en la puerta
    const perLane = 8;
    const walkers = this.makePeople(LANE_X.length * perLane);
    this.walkers.bodies = walkers;
    this.walkers.lanes.forEach((lane, li) => {
      for (let j = 0; j < perLane; j++) {
        lane.walkers.push({ z: SCAN_Z + 1.3 + j * 1.35 + this.rand() * 0.4 + li * 0.5, x: lane.x + 0.05, dest: (this.rand() * 2 - 1) * 16, speed: 1.3 + this.rand() * 0.35, wait: 0, scanned: false, scale: 0.92 + this.rand() * 0.16, phase: this.rand() * 6 });
      }
    });

    // Personas quietas en cada zona
    const spots: [number, number, number][] = [
      [19, 59.2, Math.PI], [18.2, 60.6, Math.PI], [19.8, 61.8, Math.PI], [20.3, 56, 0], // boletería
      [-18.2, 25.2, -Math.PI / 2], [-17.4, 26.6, -Math.PI / 2], [-16.4, 27.4, -Math.PI / 2], [-21, 26.4, Math.PI / 2], // recargas
      [22.6, 23.4, Math.PI / 2], [21.6, 24.8, Math.PI / 2], [22.8, 12.6, Math.PI / 2], [22.4, 11.2, Math.PI / 2], [21.4, 13.6, Math.PI / 2], [22.7, 0.4, Math.PI / 2], [21.8, -0.9, Math.PI / 2], // tiendas
      [25.2, 12, -Math.PI / 2], [25.2, 24, -Math.PI / 2], [25.2, 0, -Math.PI / 2], // vendedores
      [-30.3, 8.6, Math.PI / 2], [-27.6, 9.4, -Math.PI / 2], // caja
      [-32.6, -20, Math.PI / 2], [-31, -18.2, Math.PI], // oficina
      [0, -40.8, 0], // DJ
    ];
    const extras = this.makePeople(spots.length);
    spots.forEach(([x, z, yaw], i) => {
      const onStage = z > -41 && z < -40, inContainer = x < -29;
      p.set(x, onStage ? 1.6 : inContainer ? 0.14 : 0, z);
      q.setFromEuler(this.tmp.e.set(0, yaw, 0));
      s.setScalar(0.95 + this.rand() * 0.1);
      m.compose(p, q, s);
      extras.setMatrixAt(i, m);
    });
  }

  private updateCrowd(t: number) {
    const { m, s, p } = this.tmp;
    const beat = t * Math.PI * 2 * (124 / 60);
    for (const b of this.crowd.base) {
      const hop = Math.pow(Math.max(0, Math.sin(beat + b.phase * 0.25)), 2) * b.jump;
      p.set(b.x, hop, b.z);
      s.setScalar(b.s);
      m.compose(p, b.q, s);
      this.crowd.groups[b.group].setMatrixAt(b.index, m);
    }
    for (const g of this.crowd.groups) g.instanceMatrix.needsUpdate = true;
  }

  private updateWalkers(dt: number) {
    const { m, q, s, p } = this.tmp;
    let index = 0;
    for (const lane of this.walkers.lanes) {
      lane.flash = Math.max(0, lane.flash - dt * 1.6);
      lane.screen.color.set(C.cyan).lerp(new THREE.Color(C.green), Math.min(1, lane.flash * 1.5)).multiplyScalar(1.3 + lane.flash * 1.0);
      lane.spin = damp(lane.spin, lane.spinTarget, 7, dt);
      lane.arms.rotation.y = lane.spin;
      let limit = -Infinity; // posición de quien va adelante
      for (const w of lane.walkers) {
        if (w.wait > 0) {
          w.wait -= dt;
          if (w.wait <= 0) { w.scanned = true; this.scanned(lane); }
        } else {
          let z = w.z - w.speed * dt;
          if (!w.scanned && z < SCAN_Z) { z = SCAN_Z; w.wait = 1.1; }
          if (limit > -Infinity) z = Math.max(z, limit + 1.25);
          w.z = z;
        }
        limit = w.z;
        // ya adentro: se abre hacia su destino
        const inside = smoother(clamp01((39 - w.z) / 9));
        w.x = THREE.MathUtils.lerp(lane.x + 0.05, w.dest, inside);
        const fadeIn = smoother(clamp01((66 - w.z) / 1.5));
        const fadeOut = smoother(clamp01((w.z - 26) / 3));
        const bob = Math.abs(Math.sin(w.z * 2.2 + w.phase)) * 0.06 * (w.wait > 0 ? 0 : 1);
        p.set(w.x, bob, w.z);
        const yaw = Math.PI + Math.atan2(w.dest - (lane.x + 0.05), 9) * (inside > 0 && inside < 1 ? 1 : 0);
        q.setFromEuler(this.tmp.e.set(0, yaw, 0));
        s.setScalar(w.scale * Math.min(fadeIn, fadeOut));
        m.compose(p, q, s);
        this.walkers.bodies.setMatrixAt(index++, m);
      }
      // quien terminó de entrar vuelve al final de la fila
      const first = lane.walkers[0];
      if (first && first.z < 26.2) {
        lane.walkers.shift();
        const last = lane.walkers[lane.walkers.length - 1];
        Object.assign(first, { z: Math.max(last ? last.z + 1.4 : 0, 60 + this.rand() * 6), scanned: false, wait: 0, dest: (this.rand() * 2 - 1) * 16, speed: 1.3 + this.rand() * 0.35 });
        lane.walkers.push(first);
      }
    }
    this.walkers.bodies.instanceMatrix.needsUpdate = true;
    for (const ring of this.rings) {
      if (!ring.mesh.visible) continue;
      ring.life += dt;
      const k = ring.life / 1.1;
      ring.mesh.scale.setScalar(1 + k * 7);
      (ring.mesh.material as THREE.MeshBasicMaterial).opacity = Math.max(0, 1 - k);
      if (k >= 1) ring.mesh.visible = false;
    }
  }

  private scanned(lane: Lane) {
    lane.flash = 1;
    lane.spinTarget += (Math.PI * 2) / 3;
    const ring = this.rings.find((r) => !r.mesh.visible);
    if (ring) { ring.life = 0; ring.mesh.visible = true; ring.mesh.position.set(lane.x, 0.06, SCAN_Z - 0.6); }
    this.options.onEntry?.();
  }
}
