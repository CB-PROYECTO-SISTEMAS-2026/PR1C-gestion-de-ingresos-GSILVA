import { BadRequestException } from '@nestjs/common';

export type MapPoint = { latitude: number; longitude: number; placeName?: string | null };

const inRange = (lat: number, lng: number) => Number.isFinite(lat) && Number.isFinite(lng) && Math.abs(lat) <= 90 && Math.abs(lng) <= 180 && !(lat === 0 && lng === 0);

/**
 * Extrae coordenadas de un enlace o texto de Google Maps. Prioriza el pin exacto del lugar (!3d…!4d…) sobre el centro del
 * mapa (@lat,lng) y acepta también ?q=, ?query=, ll=, center= o un texto «-17.39, -66.15».
 */
export function parseMapText(raw: string): MapPoint | null {
  let text = raw.trim();
  try { text = decodeURIComponent(text); } catch { /* texto con % sueltos: se usa tal cual */ }
  const placeMatch = text.match(/\/maps\/place\/([^/@?]+)/);
  const placeName = placeMatch ? placeMatch[1].replace(/\+/g, ' ').trim() : null;
  const patterns = [
    /!3d(-?\d{1,2}(?:\.\d+)?)!4d(-?\d{1,3}(?:\.\d+)?)/,
    /@(-?\d{1,2}\.\d+),(-?\d{1,3}\.\d+)/,
    /[?&](?:q|query|ll|sll|center|destination|daddr)=(-?\d{1,2}\.\d+)\s*,\s*\+?(-?\d{1,3}\.\d+)/,
    /^\s*\(?\s*(-?\d{1,2}\.\d+)\s*[, ]\s*(-?\d{1,3}\.\d+)\s*\)?\s*$/,
  ];
  for (const pattern of patterns) {
    const match = text.match(pattern);
    if (match) {
      const latitude = Number(match[1]), longitude = Number(match[2]);
      if (inRange(latitude, longitude)) return { latitude: Number(latitude.toFixed(7)), longitude: Number(longitude.toFixed(7)), placeName };
    }
  }
  return null;
}

const allowedHost = (host: string) => /(^|\.)google\.[a-z]{2,3}(\.[a-z]{2})?$/.test(host) || ['maps.app.goo.gl', 'goo.gl', 'g.co'].includes(host);

/**
 * Resuelve enlaces de Google Maps, incluidos los cortos de «Compartir» (maps.app.goo.gl). Solo sigue redirecciones hacia
 * dominios de Google (lista blanca en cada salto) y con tiempo límite, para no convertirse en un proxy abierto.
 */
export async function resolveMapLink(raw: string): Promise<MapPoint> {
  const text = (raw || '').trim();
  if (!text) throw new BadRequestException('Pega el enlace de Google Maps del recinto.');
  if (text.length > 2000) throw new BadRequestException('El enlace es demasiado largo.');
  const direct = parseMapText(text);
  if (direct) return direct;
  let current: URL;
  try { current = new URL(text); } catch { throw new BadRequestException('Pega el enlace completo de Google Maps (empieza con https://) o las coordenadas, por ejemplo -17.3895, -66.1568.'); }
  if (current.protocol !== 'https:' || !allowedHost(current.hostname)) throw new BadRequestException('El enlace debe ser de Google Maps (google.com/maps o maps.app.goo.gl).');
  for (let hop = 0; hop < 6; hop++) {
    const found = parseMapText(current.toString());
    if (found) return found;
    let response: Response;
    try { response = await fetch(current, { redirect: 'manual', signal: AbortSignal.timeout(7000), headers: { 'User-Agent': 'Mozilla/5.0 (QPass Gestion de Ingresos)', 'Accept-Language': 'es' } }); }
    catch { throw new BadRequestException('No se pudo abrir el enlace de Google Maps. Revisa tu conexión o pega las coordenadas.'); }
    const location = response.headers.get('location');
    if (location) {
      const next = new URL(location, current);
      if (next.protocol !== 'https:' || !allowedHost(next.hostname)) break;
      current = next;
      continue;
    }
    if (response.ok) {
      const body = (await response.text()).slice(0, 600_000);
      const inBody = parseMapText(body.match(/https:\/\/www\.google\.[a-z.]+\/maps[^"'\s\\]+/)?.[0] ?? '') || parseMapText(body.match(/@-?\d{1,2}\.\d+,-?\d{1,3}\.\d+/)?.[0] ?? '');
      if (inBody) return inBody;
    }
    break;
  }
  throw new BadRequestException('No encontramos la ubicación en ese enlace. En Google Maps abre el lugar, toca «Compartir» → «Copiar enlace» y pégalo aquí.');
}
