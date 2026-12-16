import { lazy, Suspense, useState } from 'react';
import { CheckCircle2, ExternalLink, LoaderCircle, MapPin, MapPinned, XCircle } from 'lucide-react';
import { api, ApiError } from '../api/client';
import { State } from './ui';

const EventLocationPicker = lazy(() => import('./EventLocationPicker'));

/** Mismo criterio que el servidor: pin exacto (!3d!4d), centro (@lat,lng), ?q= / query= o texto «lat, lng». */
export function parseMapText(raw: string): { latitude: string; longitude: string; placeName: string | null } | null {
  let text = raw.trim();
  try { text = decodeURIComponent(text); } catch { /* se usa tal cual */ }
  const place = text.match(/\/maps\/place\/([^/@?]+)/)?.[1]?.replace(/\+/g, ' ').trim() ?? null;
  for (const pattern of [/!3d(-?\d{1,2}(?:\.\d+)?)!4d(-?\d{1,3}(?:\.\d+)?)/, /@(-?\d{1,2}\.\d+),(-?\d{1,3}\.\d+)/, /[?&](?:q|query|ll|sll|center|destination|daddr)=(-?\d{1,2}\.\d+)\s*,\s*\+?(-?\d{1,3}\.\d+)/, /^\s*\(?\s*(-?\d{1,2}\.\d+)\s*[, ]\s*(-?\d{1,3}\.\d+)\s*\)?\s*$/]) {
    const m = text.match(pattern);
    if (m) { const lat = Number(m[1]), lng = Number(m[2]); if (Math.abs(lat) <= 90 && Math.abs(lng) <= 180 && !(lat === 0 && lng === 0)) return { latitude: lat.toFixed(6), longitude: lng.toFixed(6), placeName: place }; }
  }
  return null;
}

type Props = { latitude: string; longitude: string; onChange: (latitude: string, longitude: string) => void; onPlaceName?: (name: string) => void };

/**
 * Ubicación del recinto a partir de un enlace de Google Maps. El enlace se convierte en coordenadas (los enlaces cortos
 * de «Compartir» se resuelven en el servidor) y el mapa muestra el punto; un clic en el mapa permite afinarlo.
 */
export default function MapLinkField({ latitude, longitude, onChange, onPlaceName }: Props) {
  const [link, setLink] = useState('');
  const [status, setStatus] = useState<{ tone: 'ok' | 'error' | 'busy'; text: string } | null>(null);
  const located = latitude && longitude;
  async function locate(value = link) {
    const text = value.trim();
    if (!text) { setStatus({ tone: 'error', text: 'Pega primero el enlace de Google Maps.' }); return; }
    const local = parseMapText(text);
    if (local) return apply(local.latitude, local.longitude, local.placeName);
    setStatus({ tone: 'busy', text: 'Buscando la ubicación del enlace…' });
    try {
      const found = await api<{ latitude: number; longitude: number; placeName?: string | null }>('/management/maps/resolve', { method: 'POST', body: JSON.stringify({ url: text }) });
      apply(found.latitude.toFixed(6), found.longitude.toFixed(6), found.placeName ?? null);
    } catch (error) {
      setStatus({ tone: 'error', text: error instanceof ApiError ? error.message : 'No se pudo leer el enlace. Intenta de nuevo.' });
    }
  }
  function apply(lat: string, lng: string, place: string | null) {
    onChange(lat, lng);
    if (place && onPlaceName) onPlaceName(place);
    setStatus({ tone: 'ok', text: `Ubicación encontrada${place ? `: ${place}` : ''}. Revisa el punto en el mapa; si hace falta, haz clic en el lugar exacto.` });
  }
  return <div className="maplink s2-wide">
    <label className="s2-field">
      <span>Enlace de Google Maps del recinto <em className="opt">(recomendado)</em></span>
      <div className="maplink-row">
        <MapPinned size={18} aria-hidden />
        <input type="url" inputMode="url" placeholder="https://maps.app.goo.gl/…  o  https://www.google.com/maps/place/…" value={link}
          onChange={e => setLink(e.target.value)} onPaste={e => { const pasted = e.clipboardData.getData('text'); window.setTimeout(() => void locate(pasted), 0); }}
          onKeyDown={e => { if (e.key === 'Enter') { e.preventDefault(); void locate(); } }} aria-describedby="maplink-help" />
        <button type="button" className="btn btn-secondary btn-sm" onClick={() => void locate()}>{status?.tone === 'busy' ? <LoaderCircle className="spin" size={16} /> : <MapPin size={16} />}Ubicar</button>
      </div>
      <small id="maplink-help" className="field-hint">En Google Maps busca el lugar → <b>Compartir</b> → <b>Copiar enlace</b> y pégalo aquí. También puedes pegar coordenadas como <code>-17.3895, -66.1568</code>.</small>
    </label>
    {status && <p className={`maplink-status is-${status.tone}`} role={status.tone === 'error' ? 'alert' : 'status'}>{status.tone === 'ok' ? <CheckCircle2 size={16} /> : status.tone === 'error' ? <XCircle size={16} /> : <LoaderCircle className="spin" size={16} />}{status.text}</p>}
    <div className="maplink-map">
      <Suspense fallback={<State />}><EventLocationPicker latitude={latitude} longitude={longitude} onChange={(lat, lng) => { onChange(lat, lng); setStatus({ tone: 'ok', text: 'Punto ajustado en el mapa.' }); }} /></Suspense>
      <div className="maplink-foot">
        {located ? <><span><MapPin size={14} aria-hidden />Punto guardado: {Number(latitude).toFixed(5)}, {Number(longitude).toFixed(5)}</span><a className="s2-text" href={`https://www.google.com/maps/search/?api=1&query=${latitude},${longitude}`} target="_blank" rel="noreferrer">Verificar en Google Maps <ExternalLink size={12} aria-hidden /></a><button type="button" className="s2-text" onClick={() => { onChange('', ''); setStatus(null); }}>Quitar ubicación</button></>
          : <span className="ds-muted">Sin ubicación todavía: el evento se publica igual, pero sin mapa ni botón «Cómo llegar».</span>}
      </div>
    </div>
  </div>;
}
