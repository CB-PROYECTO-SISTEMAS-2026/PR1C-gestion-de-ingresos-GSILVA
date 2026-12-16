import * as THREE from 'three';
import QRCode from 'qrcode';

/**
 * Utilidades 3D compartidas por todas las escenas de QPass (recorrido, vitrina, laboratorio de manillas y mini escenas).
 * Todo se genera por código: no hay modelos externos que descargar, así la portada carga rápido.
 */

export type Quality = 'high' | 'low';

export const FONT = "'Plus Jakarta Sans Variable', 'Plus Jakarta Sans', 'Inter Variable', system-ui, sans-serif";

export function webglAvailable(): boolean {
  try {
    const canvas = document.createElement('canvas');
    return !!(canvas.getContext('webgl2') || canvas.getContext('webgl'));
  } catch { return false; }
}

export const reducedMotion = () => typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches;

/** Calidad según el equipo: teléfonos y equipos modestos usan menos píxeles y menos objetos. */
export function pickQuality(): Quality {
  if (typeof matchMedia !== 'function') return 'low';
  const coarse = matchMedia('(pointer: coarse)').matches;
  const cores = navigator.hardwareConcurrency ?? 4;
  return coarse || innerWidth < 820 || cores <= 4 ? 'low' : 'high';
}

export function makeRenderer(canvas: HTMLCanvasElement, quality: Quality, { alpha = false, antialias = false } = {}) {
  const renderer = new THREE.WebGLRenderer({ canvas, antialias, alpha, powerPreference: 'high-performance', stencil: false });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, quality === 'high' ? 1.6 : 1.2));
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.05;
  if (alpha) renderer.setClearColor(0x000000, 0);
  return renderer;
}

/** Espera a que la tipografía de la marca esté lista antes de dibujar texto en texturas. */
export async function fontsReady() {
  try {
    await Promise.race([
      Promise.all([document.fonts.load(`800 64px ${FONT}`), document.fonts.load(`600 32px ${FONT}`)]),
      new Promise((resolve) => setTimeout(resolve, 1200)),
    ]);
  } catch { /* sin fuentes: se usa la del sistema */ }
}

export function canvasTexture(width: number, height: number, draw: (ctx: CanvasRenderingContext2D, w: number, h: number) => void, repeat?: [number, number]) {
  const canvas = document.createElement('canvas');
  canvas.width = width; canvas.height = height;
  const ctx = canvas.getContext('2d')!;
  draw(ctx, width, height);
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.anisotropy = 4;
  if (repeat) { texture.wrapS = texture.wrapT = THREE.RepeatWrapping; texture.repeat.set(repeat[0], repeat[1]); }
  return texture;
}

/** Redibuja una textura de lienzo existente (para cambios en vivo, por ejemplo el nombre en la manilla). */
export function redraw(texture: THREE.CanvasTexture, draw: (ctx: CanvasRenderingContext2D, w: number, h: number) => void) {
  const canvas = texture.image as HTMLCanvasElement;
  const ctx = canvas.getContext('2d')!;
  ctx.clearRect(0, 0, canvas.width, canvas.height);
  draw(ctx, canvas.width, canvas.height);
  texture.needsUpdate = true;
}

export function roundRect(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, r: number) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}

/** Dibuja un QR real (decorativo) en un lienzo, sin generar imágenes intermedias. */
export function drawQr(ctx: CanvasRenderingContext2D, text: string, x: number, y: number, size: number, dark = '#0b1020', light = '#ffffff') {
  const qr = QRCode.create(text, { errorCorrectionLevel: 'M' });
  const count = qr.modules.size;
  const cell = size / (count + 2);
  ctx.fillStyle = light;
  ctx.fillRect(x, y, size, size);
  ctx.fillStyle = dark;
  for (let row = 0; row < count; row++) {
    for (let col = 0; col < count; col++) {
      if (qr.modules.get(row, col)) ctx.fillRect(x + (col + 1) * cell, y + (row + 1) * cell, Math.ceil(cell), Math.ceil(cell));
    }
  }
}

/** Material que brilla (supera el umbral del bloom). */
export const glow = (color: THREE.ColorRepresentation, intensity = 2.4) => new THREE.MeshBasicMaterial({ color: new THREE.Color(color).multiplyScalar(intensity) });

/** Mezcla un color hex con blanco (para el núcleo de los neones). */
export function mixWhite(hex: string, amount: number) {
  const c = new THREE.Color(hex).lerp(new THREE.Color('#ffffff'), amount);
  return `#${c.getHexString()}`;
}

/** Letrero de neón: texto con halo en una textura aditiva. Devuelve un plano de `height` metros de alto. */
export function neonSign(text: string, color: string, height = 1.2, intensity = 2.2) {
  const fontSize = 120;
  const measure = document.createElement('canvas').getContext('2d')!;
  measure.font = `800 ${fontSize}px ${FONT}`;
  const textWidth = measure.measureText(text).width;
  const pad = 70;
  const width = Math.ceil(textWidth + pad * 2);
  const canvasHeight = fontSize + pad * 2;
  const texture = canvasTexture(width, canvasHeight, (ctx, w, h) => {
    ctx.font = `800 ${fontSize}px ${FONT}`;
    ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    ctx.shadowColor = color;
    for (const blur of [60, 30, 12]) { ctx.shadowBlur = blur; ctx.fillStyle = color; ctx.fillText(text, w / 2, h / 2 + 6); }
    ctx.shadowBlur = 4; ctx.fillStyle = mixWhite(color, 0.55); ctx.globalAlpha = 0.9;
    ctx.fillText(text, w / 2, h / 2 + 6);
  });
  const k = intensity * 0.62;
  const material = new THREE.MeshBasicMaterial({ map: texture, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, color: new THREE.Color(k, k, k), fog: false });
  const mesh = new THREE.Mesh(new THREE.PlaneGeometry(height * (width / canvasHeight), height), material);
  mesh.renderOrder = 2;
  return mesh;
}

/** Cono de luz volumétrica falso (aditivo, bordes suaves). La punta queda en el origen y el haz apunta hacia -Y. */
export function beam(color: THREE.ColorRepresentation, length: number, radius: number, opacity = 0.35) {
  const geometry = new THREE.ConeGeometry(radius, length, 40, 1, true);
  geometry.translate(0, -length / 2, 0); // la punta (v = 1) queda en el origen y la base en -Y
  const material = new THREE.ShaderMaterial({
    uniforms: { uColor: { value: new THREE.Color(color) }, uOpacity: { value: opacity } },
    vertexShader: /* glsl */`
      varying float vAlong; varying vec3 vN; varying vec3 vV;
      void main() {
        vAlong = uv.y;
        vec4 mv = modelViewMatrix * vec4(position, 1.0);
        vN = normalize(normalMatrix * normal);
        vV = normalize(-mv.xyz);
        gl_Position = projectionMatrix * mv;
      }`,
    fragmentShader: /* glsl */`
      uniform vec3 uColor; uniform float uOpacity;
      varying float vAlong; varying vec3 vN; varying vec3 vV;
      void main() {
        vec3 n = vN / max(length(vN), 1e-4);
        vec3 v = vV / max(length(vV), 1e-4);
        float edge = pow(clamp(abs(dot(n, v)), 1e-4, 1.0), 2.2);
        float along = pow(clamp(vAlong, 0.0, 1.0), 1.3);
        gl_FragColor = vec4(max(uColor * uOpacity * edge * along, vec3(0.0)), 1.0);
      }`,
    transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide,
  });
  const mesh = new THREE.Mesh(geometry, material);
  mesh.renderOrder = 3;
  return mesh;
}

/**
 * Puntos luminosos (estrellas, luces de ciudad, flashes de teléfonos, focos de guirnalda).
 * `attenuate`: el tamaño está en metros y disminuye con la distancia; si no, en píxeles.
 */
export function glowPoints(positions: Float32Array, colors: Float32Array, sizes: Float32Array, { attenuate = true, twinkle = 0.4, speed = 1.6 } = {}) {
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  geometry.setAttribute('color', new THREE.BufferAttribute(colors, 3));
  geometry.setAttribute('aSize', new THREE.BufferAttribute(sizes, 1));
  const phases = new Float32Array(sizes.length);
  for (let i = 0; i < phases.length; i++) phases[i] = Math.random() * Math.PI * 2;
  geometry.setAttribute('aPhase', new THREE.BufferAttribute(phases, 1));
  const material = new THREE.ShaderMaterial({
    uniforms: { uTime: { value: 0 }, uScale: { value: 600 }, uPixel: { value: 1 }, uTwinkle: { value: twinkle }, uSpeed: { value: speed } },
    vertexShader: /* glsl */`
      attribute float aSize; attribute float aPhase;
      uniform float uTime; uniform float uScale; uniform float uPixel; uniform float uTwinkle; uniform float uSpeed;
      varying vec3 vColor; varying float vA;
      void main() {
        vColor = color;
        vA = 1.0 - uTwinkle + uTwinkle * (0.5 + 0.5 * sin(uTime * uSpeed + aPhase));
        vec4 mv = modelViewMatrix * vec4(position, 1.0);
        gl_Position = projectionMatrix * mv;
        ${attenuate ? 'gl_PointSize = max(1.5, aSize * uScale / -mv.z);' : 'gl_PointSize = aSize * uPixel;'}
      }`,
    fragmentShader: /* glsl */`
      varying vec3 vColor; varying float vA;
      void main() {
        float d = length(gl_PointCoord - 0.5);
        float core = 1.0 - smoothstep(0.0, 0.5, d);
        float a = core * core * vA;
        gl_FragColor = vec4(vColor * a * 1.6, 1.0);
      }`,
    vertexColors: true, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
  });
  const points = new THREE.Points(geometry, material);
  points.frustumCulled = false;
  return points;
}

/** Entorno de reflejos "neón": cúpula oscura con paneles de color. Da brillo a metales, vidrio y piso mojado. */
export function neonEnvironment(renderer: THREE.WebGLRenderer, palette: THREE.ColorRepresentation[] = ['#7c5cfc', '#22d3ee', '#f472b6', '#ffd29a']) {
  const env = new THREE.Scene();
  const dome = new THREE.Mesh(new THREE.SphereGeometry(30, 32, 16), new THREE.MeshBasicMaterial({ color: 0x0b0d22, side: THREE.BackSide }));
  env.add(dome);
  palette.forEach((color, i) => {
    const panel = new THREE.Mesh(new THREE.PlaneGeometry(14, 6), new THREE.MeshBasicMaterial({ color: new THREE.Color(color).multiplyScalar(2.2), side: THREE.DoubleSide }));
    const angle = (i / palette.length) * Math.PI * 2;
    panel.position.set(Math.cos(angle) * 20, 8 + (i % 2) * 6, Math.sin(angle) * 20);
    panel.lookAt(0, 0, 0);
    env.add(panel);
  });
  const top = new THREE.Mesh(new THREE.PlaneGeometry(26, 26), new THREE.MeshBasicMaterial({ color: new THREE.Color('#c9d4ff').multiplyScalar(0.6), side: THREE.DoubleSide }));
  top.position.y = 26; top.rotation.x = Math.PI / 2; env.add(top);
  const pmrem = new THREE.PMREMGenerator(renderer);
  const texture = pmrem.fromScene(env, 0.035).texture;
  pmrem.dispose();
  env.traverse((object) => { const mesh = object as THREE.Mesh; if (mesh.isMesh) { mesh.geometry.dispose(); (mesh.material as THREE.Material).dispose(); } });
  return texture;
}

/** Libera geometrías, materiales y texturas de un árbol de objetos. */
export function disposeTree(root: THREE.Object3D) {
  root.traverse((object) => {
    const mesh = object as THREE.Mesh;
    if (mesh.geometry) mesh.geometry.dispose();
    const materials = Array.isArray(mesh.material) ? mesh.material : mesh.material ? [mesh.material] : [];
    for (const material of materials) {
      for (const value of Object.values(material)) if (value instanceof THREE.Texture) value.dispose();
      const uniforms = (material as THREE.ShaderMaterial).uniforms;
      if (uniforms) for (const uniform of Object.values(uniforms)) if (uniform.value instanceof THREE.Texture) uniform.value.dispose();
      material.dispose();
    }
  });
}

export const clamp01 = (v: number) => Math.min(1, Math.max(0, v));
export const smoother = (t: number) => t * t * t * (t * (t * 6 - 15) + 10);
export const easeInOutCubic = (t: number) => (t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2);
export const damp = (current: number, target: number, lambda: number, dt: number) => current + (target - current) * (1 - Math.exp(-lambda * dt));

/** Generador pseudoaleatorio con semilla: la escena se ve igual en cada visita. */
export function seeded(seed = 7) {
  let s = seed >>> 0;
  return () => { s = (s + 0x6d2b79f5) >>> 0; let t = s; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
}
