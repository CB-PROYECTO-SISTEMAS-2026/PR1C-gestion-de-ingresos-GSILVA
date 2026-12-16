import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';
import { FONT, canvasTexture, drawQr, redraw, roundRect } from './kit';

/**
 * Objetos del sistema hechos en 3D: entrada, manilla, moneda de puntos, teléfono y comprobante de liquidación.
 * Cada uno devuelve su grupo y, si aplica, una función `update` para cambiar el texto en vivo.
 */

export type TicketData = { event: string; holder: string; day: string; kind?: string; code?: string; colorA?: string; colorB?: string };
export type BandData = { event: string; holder: string; day: string; color: string; code?: string };

const fitText = (ctx: CanvasRenderingContext2D, text: string, max: number, weight: number, size: number) => {
  let s = size;
  do { ctx.font = `${weight} ${s}px ${FONT}`; s -= 2; } while (ctx.measureText(text).width > max && s > 14);
};

function wrap(ctx: CanvasRenderingContext2D, text: string, max: number) {
  const words = text.split(' ');
  const lines: string[] = [];
  let line = '';
  for (const word of words) {
    const test = line ? `${line} ${word}` : word;
    if (ctx.measureText(test).width > max && line) { lines.push(line); line = word; } else line = test;
  }
  if (line) lines.push(line);
  return lines.slice(0, 2);
}

/* ------------------------------------------------------------------ Entrada */

function drawTicketFront(ctx: CanvasRenderingContext2D, w: number, h: number, d: TicketData) {
  const a = d.colorA ?? '#7c5cfc', b = d.colorB ?? '#22d3ee';
  const g = ctx.createLinearGradient(0, 0, w, h);
  g.addColorStop(0, a); g.addColorStop(1, b);
  ctx.fillStyle = g; ctx.fillRect(0, 0, w, h);
  // brillo y textura
  const shine = ctx.createRadialGradient(w * 0.2, h * 0.1, 10, w * 0.2, h * 0.1, w * 0.7);
  shine.addColorStop(0, 'rgba(255,255,255,.35)'); shine.addColorStop(1, 'rgba(255,255,255,0)');
  ctx.fillStyle = shine; ctx.fillRect(0, 0, w, h);
  ctx.globalAlpha = 0.08; ctx.strokeStyle = '#fff'; ctx.lineWidth = 2;
  for (let i = -h; i < w; i += 26) { ctx.beginPath(); ctx.moveTo(i, 0); ctx.lineTo(i + h, h); ctx.stroke(); }
  ctx.globalAlpha = 1;
  const stub = w * 0.7;
  // troquel
  ctx.setLineDash([10, 12]); ctx.strokeStyle = 'rgba(255,255,255,.65)'; ctx.lineWidth = 4;
  ctx.beginPath(); ctx.moveTo(stub, 30); ctx.lineTo(stub, h - 30); ctx.stroke(); ctx.setLineDash([]);
  ctx.fillStyle = '#fff';
  ctx.font = `700 28px ${FONT}`; ctx.globalAlpha = 0.85;
  ctx.fillText(`QPASS · ${(d.kind ?? 'ENTRADA').toUpperCase()}`, 56, 78);
  ctx.globalAlpha = 1;
  ctx.font = `800 74px ${FONT}`;
  const lines = wrap(ctx, d.event, stub - 110);
  lines.forEach((line, i) => ctx.fillText(line, 56, 170 + i * 78));
  const base = 170 + lines.length * 78 + 24;
  ctx.font = `600 30px ${FONT}`; ctx.globalAlpha = 0.8; ctx.fillText('TITULAR', 56, base); ctx.fillText('JORNADA', 56 + 360, base);
  ctx.globalAlpha = 1; ctx.font = `700 40px ${FONT}`;
  fitText(ctx, d.holder, 330, 700, 40); ctx.fillText(d.holder, 56, base + 48);
  ctx.font = `700 40px ${FONT}`; ctx.fillText(d.day, 56 + 360, base + 48);
  // talón con QR
  const qrSize = Math.min(w - stub - 90, h - 170);
  const qx = stub + (w - stub - qrSize) / 2, qy = 70;
  ctx.fillStyle = '#fff'; roundRect(ctx, qx - 14, qy - 14, qrSize + 28, qrSize + 28, 22); ctx.fill();
  drawQr(ctx, `QPASS|${d.event}|${d.holder}|${d.day}`, qx, qy, qrSize);
  ctx.fillStyle = '#fff'; ctx.font = `700 30px ${FONT}`; ctx.textAlign = 'center';
  ctx.fillText(d.code ?? 'E1-00042', stub + (w - stub) / 2, qy + qrSize + 70);
  ctx.textAlign = 'left';
}

function drawTicketBack(ctx: CanvasRenderingContext2D, w: number, h: number) {
  ctx.fillStyle = '#0c1024'; ctx.fillRect(0, 0, w, h);
  ctx.strokeStyle = 'rgba(124,92,252,.35)'; ctx.lineWidth = 2;
  for (let r = 40; r < w; r += 42) { ctx.beginPath(); ctx.arc(w * 0.82, h * 0.5, r, 0, Math.PI * 2); ctx.stroke(); }
  ctx.fillStyle = '#fff'; ctx.font = `800 120px ${FONT}`; ctx.fillText('QPASS', 60, h / 2 + 30);
  ctx.font = `600 30px ${FONT}`; ctx.fillStyle = '#a5adc8';
  ctx.fillText('Entrada personal · válida con tu foto', 64, h / 2 + 90);
  ctx.fillText('El código no guarda saldo ni datos personales', 64, h / 2 + 134);
}

export function makeTicket(data: TicketData, { emissive = 0.35 } = {}) {
  const front = canvasTexture(1400, 660, (ctx, w, h) => drawTicketFront(ctx, w, h, data));
  const back = canvasTexture(1400, 660, drawTicketBack);
  const edge = new THREE.MeshStandardMaterial({ color: data.colorA ?? '#7c5cfc', roughness: 0.4, metalness: 0.3 });
  const face = (map: THREE.Texture) => new THREE.MeshStandardMaterial({ map, roughness: 0.32, metalness: 0.15, emissive: '#ffffff', emissiveMap: map, emissiveIntensity: emissive });
  const geometry = new RoundedBoxGeometry(3.6, 1.7, 0.05, 3, 0.1);
  const mesh = new THREE.Mesh(geometry, [edge, edge, edge, edge, face(front), face(back)]);
  const group = new THREE.Group();
  group.add(mesh);
  return {
    group,
    update(next: TicketData) {
      redraw(front, (ctx, w, h) => drawTicketFront(ctx, w, h, next));
      edge.color.set(next.colorA ?? '#7c5cfc');
    },
  };
}

/* ------------------------------------------------------------------ Manilla */

function drawBand(ctx: CanvasRenderingContext2D, w: number, h: number, d: BandData) {
  ctx.fillStyle = d.color; ctx.fillRect(0, 0, w, h);
  // tejido
  ctx.globalAlpha = 0.16;
  for (let x = 0; x < w; x += 6) { ctx.fillStyle = x % 12 ? '#000' : '#fff'; ctx.fillRect(x, 0, 3, h); }
  for (let y = 0; y < h; y += 5) { ctx.fillStyle = '#000'; ctx.fillRect(0, y, w, 1); }
  ctx.globalAlpha = 1;
  // bordes
  ctx.fillStyle = 'rgba(255,255,255,.75)'; ctx.fillRect(0, 10, w, 5); ctx.fillRect(0, h - 15, w, 5);
  ctx.fillStyle = '#fff'; ctx.font = `800 ${Math.round(h * 0.36)}px ${FONT}`; ctx.textBaseline = 'middle';
  const chunk = `${d.event.toUpperCase()}  ✦  ${d.day.toUpperCase()}  ✦  QPASS  ✦  `;
  const width = ctx.measureText(chunk).width;
  for (let x = 20; x < w; x += width) ctx.fillText(chunk, x, h / 2 + 2);
}

function drawTag(ctx: CanvasRenderingContext2D, w: number, h: number, d: BandData) {
  ctx.fillStyle = '#f7f8fc'; ctx.fillRect(0, 0, w, h);
  ctx.fillStyle = d.color; ctx.fillRect(0, 0, w, 54);
  ctx.fillStyle = '#fff'; ctx.font = `800 34px ${FONT}`; ctx.textAlign = 'center'; ctx.fillText('QPASS', w / 2, 40);
  const size = w - 96;
  drawQr(ctx, `QPASS|BAND|${d.code ?? 'V-1042'}|${d.holder}`, 48, 76, size);
  ctx.fillStyle = '#0b1020'; ctx.font = `700 26px ${FONT}`;
  fitText(ctx, d.holder, w - 40, 700, 26); ctx.fillText(d.holder, w / 2, h - 46);
  ctx.font = `600 20px ${FONT}`; ctx.fillStyle = '#5b6280'; ctx.fillText(d.code ?? 'V-1042', w / 2, h - 16);
  ctx.textAlign = 'left';
}

export function makeWristband(data: BandData) {
  const bandTex = canvasTexture(2048, 128, (ctx, w, h) => drawBand(ctx, w, h, data));
  bandTex.wrapS = THREE.RepeatWrapping;
  const tagTex = canvasTexture(360, 470, (ctx, w, h) => drawTag(ctx, w, h, data));
  const bandMat = new THREE.MeshStandardMaterial({ map: bandTex, roughness: 0.78, metalness: 0.05, emissive: '#ffffff', emissiveMap: bandTex, emissiveIntensity: 0.12 });
  const innerMat = new THREE.MeshStandardMaterial({ color: new THREE.Color(data.color).multiplyScalar(0.55), roughness: 0.9, side: THREE.BackSide });
  const group = new THREE.Group();
  const outer = new THREE.Mesh(new THREE.CylinderGeometry(1, 1, 0.42, 160, 1, true), bandMat);
  const inner = new THREE.Mesh(new THREE.CylinderGeometry(0.985, 0.985, 0.42, 120, 1, true), innerMat);
  const ring = new THREE.Group();
  ring.add(outer, inner);
  ring.scale.set(1.12, 1, 0.94);
  group.add(ring);
  const plastic = new THREE.MeshStandardMaterial({ color: '#f2f4fb', roughness: 0.25, metalness: 0.05 });
  const tagFace = new THREE.MeshStandardMaterial({ map: tagTex, roughness: 0.3, emissive: '#ffffff', emissiveMap: tagTex, emissiveIntensity: 0.18 });
  const tag = new THREE.Mesh(new RoundedBoxGeometry(0.62, 0.8, 0.1, 3, 0.06), [plastic, plastic, plastic, plastic, tagFace, plastic]);
  tag.position.set(0, 0, 0.99);
  group.add(tag);
  const clip = new THREE.Mesh(new THREE.CylinderGeometry(0.07, 0.07, 0.5, 20), new THREE.MeshStandardMaterial({ color: '#c8cede', metalness: 1, roughness: 0.2 }));
  clip.position.set(0, 0, 0.91);
  group.add(clip);
  return {
    group,
    tag,
    update(next: BandData) {
      redraw(bandTex, (ctx, w, h) => drawBand(ctx, w, h, next));
      redraw(tagTex, (ctx, w, h) => drawTag(ctx, w, h, next));
      innerMat.color.set(next.color).multiplyScalar(0.55);
    },
  };
}

/* ------------------------------------------------------------------ Moneda de puntos */

export function makeCoin(color = '#f6c453') {
  const face = canvasTexture(512, 512, (ctx, w, h) => {
    const g = ctx.createRadialGradient(w * 0.4, h * 0.35, 20, w / 2, h / 2, w / 2);
    g.addColorStop(0, '#fff3c4'); g.addColorStop(0.55, color); g.addColorStop(1, '#a86f12');
    ctx.fillStyle = g; ctx.fillRect(0, 0, w, h);
    ctx.strokeStyle = 'rgba(120,70,0,.55)'; ctx.lineWidth = 10;
    ctx.beginPath(); ctx.arc(w / 2, h / 2, w * 0.42, 0, Math.PI * 2); ctx.stroke();
    ctx.lineWidth = 3; ctx.beginPath(); ctx.arc(w / 2, h / 2, w * 0.38, 0, Math.PI * 2); ctx.stroke();
    ctx.fillStyle = 'rgba(110,62,0,.85)'; ctx.textAlign = 'center';
    ctx.font = `800 190px ${FONT}`; ctx.fillText('Q', w / 2, h / 2 + 64);
    ctx.font = `700 40px ${FONT}`; ctx.fillText('PUNTOS', w / 2, h / 2 + 110);
    ctx.font = `700 46px ${FONT}`; ctx.fillText('✦', w / 2, h / 2 - 96);
  });
  const ridge = canvasTexture(512, 32, (ctx, w, h) => {
    ctx.fillStyle = '#c98f22'; ctx.fillRect(0, 0, w, h);
    ctx.fillStyle = '#ffe08a'; for (let x = 0; x < w; x += 8) ctx.fillRect(x, 0, 4, h);
  });
  const metal = (map: THREE.Texture) => new THREE.MeshStandardMaterial({ map, metalness: 0.85, roughness: 0.28, emissive: '#5a3a00', emissiveIntensity: 0.25 });
  const mesh = new THREE.Mesh(new THREE.CylinderGeometry(1, 1, 0.14, 72), [metal(ridge), metal(face), metal(face)]);
  mesh.rotation.x = Math.PI / 2;
  const group = new THREE.Group();
  group.add(mesh);
  return { group };
}

/* ------------------------------------------------------------------ Teléfono */

export type PhoneScreen = 'wallet' | 'ticket' | 'dashboard';

export function drawPhoneScreen(ctx: CanvasRenderingContext2D, w: number, h: number, kind: PhoneScreen, data: { title?: string; holder?: string; balance?: number; color?: string; day?: string } = {}) {
  const accent = data.color ?? '#7c5cfc';
  ctx.clearRect(0, 0, w, h);
  ctx.save();
  roundRect(ctx, 0, 0, w, h, 64); ctx.clip();
  const bg = ctx.createLinearGradient(0, 0, 0, h);
  bg.addColorStop(0, '#141a36'); bg.addColorStop(1, '#070912');
  ctx.fillStyle = bg; ctx.fillRect(0, 0, w, h);
  const glowG = ctx.createRadialGradient(w * 0.8, h * 0.05, 10, w * 0.8, h * 0.05, w);
  glowG.addColorStop(0, `${accent}aa`); glowG.addColorStop(1, 'transparent');
  ctx.fillStyle = glowG; ctx.fillRect(0, 0, w, h);
  // barra de estado
  ctx.fillStyle = '#fff'; ctx.font = `700 26px ${FONT}`; ctx.fillText('21:45', 46, 64);
  ctx.fillRect(w - 110, 44, 56, 24);
  ctx.fillStyle = '#a5adc8'; ctx.font = `700 22px ${FONT}`; ctx.fillText('QPASS', 46, 140);
  ctx.fillStyle = '#fff';
  if (kind === 'wallet') {
    ctx.font = `600 30px ${FONT}`; ctx.fillStyle = '#a5adc8'; ctx.fillText('Mi billetera', 46, 196);
    const balance = String(data.balance ?? 350);
    ctx.fillStyle = '#fff'; ctx.font = `800 150px ${FONT}`; ctx.fillText(balance, 40, 360);
    const balanceWidth = ctx.measureText(balance).width;
    ctx.font = `700 44px ${FONT}`; ctx.fillStyle = '#22d3ee'; ctx.fillText('pts', 56 + balanceWidth, 360);
    ctx.fillStyle = '#a5adc8'; ctx.font = `600 26px ${FONT}`; ctx.fillText(data.title ?? 'Neon Pulse', 46, 410);
    const rows: [string, string, string][] = [['Recarga · Barra 1', '+ 200', '#2fd28f'], ['Cerveza artesanal', '− 25', '#fff'], ['Hamburguesa clásica', '− 45', '#fff'], ['Recarga · Barra 2', '+ 100', '#2fd28f']];
    rows.forEach(([label, value, color], i) => {
      const y = 500 + i * 132;
      ctx.fillStyle = 'rgba(255,255,255,.06)'; roundRect(ctx, 36, y, w - 72, 108, 28); ctx.fill();
      ctx.fillStyle = '#e9ecf8'; ctx.font = `600 28px ${FONT}`; ctx.fillText(label, 70, y + 64);
      ctx.fillStyle = color; ctx.font = `800 32px ${FONT}`; ctx.textAlign = 'right'; ctx.fillText(value, w - 70, y + 66); ctx.textAlign = 'left';
    });
  } else if (kind === 'ticket') {
    ctx.font = `600 30px ${FONT}`; ctx.fillStyle = '#a5adc8'; ctx.fillText(data.day ? `Mi entrada · ${data.day}` : 'Mi entrada', 46, 196);
    ctx.fillStyle = '#fff'; ctx.font = `800 52px ${FONT}`;
    wrap(ctx, data.title ?? 'Neon Pulse', w - 92).forEach((line, i) => ctx.fillText(line, 46, 270 + i * 58));
    const size = w - 150;
    ctx.fillStyle = '#fff'; roundRect(ctx, 75 - 18, 420 - 18, size + 36, size + 36, 36); ctx.fill();
    drawQr(ctx, `QPASS|PHONE|${data.holder ?? 'Ana Rojas'}`, 75, 420, size);
    ctx.fillStyle = '#fff'; ctx.font = `700 40px ${FONT}`; ctx.textAlign = 'center';
    ctx.fillText(data.holder ?? 'Ana Rojas', w / 2, 420 + size + 110);
    ctx.fillStyle = '#a5adc8'; ctx.font = `600 26px ${FONT}`; ctx.fillText('Muestra este QR en la puerta', w / 2, 420 + size + 158);
    ctx.textAlign = 'left';
  } else {
    ctx.font = `600 30px ${FONT}`; ctx.fillStyle = '#a5adc8'; ctx.fillText('Centro de control', 46, 196);
    const cards: [string, string][] = [['Personas dentro', '1.284'], ['Ventas hoy', '8.420 pts'], ['Recargas', 'Bs 6.150']];
    cards.forEach(([label, value], i) => {
      const y = 240 + i * 170;
      ctx.fillStyle = 'rgba(255,255,255,.06)'; roundRect(ctx, 36, y, w - 72, 148, 30); ctx.fill();
      ctx.fillStyle = '#a5adc8'; ctx.font = `600 26px ${FONT}`; ctx.fillText(label, 70, y + 52);
      ctx.fillStyle = '#fff'; ctx.font = `800 54px ${FONT}`; ctx.fillText(value, 70, y + 116);
    });
    const top = 780;
    for (let i = 0; i < 9; i++) {
      const bh = 80 + ((i * 53) % 170);
      const grad = ctx.createLinearGradient(0, top + 260 - bh, 0, top + 260);
      grad.addColorStop(0, '#22d3ee'); grad.addColorStop(1, accent);
      ctx.fillStyle = grad; roundRect(ctx, 50 + i * 56, top + 260 - bh, 34, bh, 10); ctx.fill();
    }
  }
  ctx.restore();
}

export function makePhone(kind: PhoneScreen, data: Parameters<typeof drawPhoneScreen>[4] = {}) {
  const screenTex = canvasTexture(640, 1300, (ctx, w, h) => drawPhoneScreen(ctx, w, h, kind, data));
  const body = new THREE.Mesh(new RoundedBoxGeometry(1.62, 3.3, 0.16, 4, 0.22), new THREE.MeshStandardMaterial({ color: '#1a1e2e', metalness: 0.7, roughness: 0.3 }));
  const screen = new THREE.Mesh(new THREE.PlaneGeometry(1.5, 3.05), new THREE.MeshBasicMaterial({ map: screenTex, transparent: true, color: new THREE.Color(1.15, 1.15, 1.15) }));
  screen.position.z = 0.082;
  const island = new THREE.Mesh(new RoundedBoxGeometry(0.42, 0.11, 0.02, 2, 0.05), new THREE.MeshBasicMaterial({ color: '#000' }));
  island.position.set(0, 1.42, 0.09);
  const group = new THREE.Group();
  group.add(body, screen, island);
  return {
    group,
    update(nextKind: PhoneScreen, next: Parameters<typeof drawPhoneScreen>[4] = {}) { redraw(screenTex, (ctx, w, h) => drawPhoneScreen(ctx, w, h, nextKind, next)); },
  };
}

/* ------------------------------------------------------------------ Comprobante de liquidación */

export function makeReceipt() {
  const tex = canvasTexture(840, 1160, (ctx, w, h) => {
    ctx.fillStyle = '#fbfbf7'; ctx.fillRect(0, 0, w, h);
    ctx.fillStyle = '#7c5cfc'; ctx.fillRect(0, 0, w, 18);
    ctx.fillStyle = '#0b1020'; ctx.font = `800 46px ${FONT}`; ctx.fillText('QPASS', 60, 110);
    ctx.fillStyle = '#5b6280'; ctx.font = `600 26px ${FONT}`; ctx.fillText('Comprobante de liquidación', 60, 152);
    ctx.fillStyle = '#0b1020'; ctx.font = `800 54px ${FONT}`; ctx.fillText('Food Truck Norte', 60, 260);
    const rows: [string, string][] = [['Evento', 'Neon Pulse'], ['Ventas registradas', '412'], ['Monto liquidado', 'Bs 12.480'], ['Aprobado por', 'Administración'], ['Entregado a', 'Titular verificado'], ['Fecha', '02/12/2026']];
    rows.forEach(([k, v], i) => {
      const y = 360 + i * 92;
      ctx.strokeStyle = '#e3e5ee'; ctx.lineWidth = 2; ctx.beginPath(); ctx.moveTo(60, y + 30); ctx.lineTo(w - 60, y + 30); ctx.stroke();
      ctx.fillStyle = '#5b6280'; ctx.font = `600 28px ${FONT}`; ctx.fillText(k, 60, y);
      ctx.fillStyle = '#0b1020'; ctx.font = `700 30px ${FONT}`; ctx.textAlign = 'right'; ctx.fillText(v, w - 60, y); ctx.textAlign = 'left';
    });
    ctx.save();
    ctx.translate(w * 0.66, h * 0.86); ctx.rotate(-0.22);
    ctx.strokeStyle = '#1aa36f'; ctx.lineWidth = 8; roundRect(ctx, -170, -62, 340, 124, 20); ctx.stroke();
    ctx.fillStyle = '#1aa36f'; ctx.font = `800 70px ${FONT}`; ctx.textAlign = 'center'; ctx.fillText('PAGADO', 0, 26);
    ctx.restore();
    ctx.fillStyle = '#9aa0b8'; ctx.font = `600 22px ${FONT}`; ctx.fillText('Nada se paga dos veces · registro auditado', 60, h - 60);
  });
  const geometry = new THREE.PlaneGeometry(2.1, 2.9, 24, 1);
  const pos = geometry.attributes.position as THREE.BufferAttribute;
  for (let i = 0; i < pos.count; i++) { const x = pos.getX(i); pos.setZ(i, Math.sin((x / 2.1) * Math.PI) * 0.08 - Math.abs(x) * 0.04); }
  geometry.computeVertexNormals();
  const paper = new THREE.MeshStandardMaterial({ map: tex, roughness: 0.85, side: THREE.DoubleSide, emissive: '#ffffff', emissiveMap: tex, emissiveIntensity: 0.12 });
  const group = new THREE.Group();
  group.add(new THREE.Mesh(geometry, paper));
  return { group };
}
