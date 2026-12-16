import { useEffect, useRef } from 'react';
import * as L from 'leaflet';
import 'leaflet/dist/leaflet.css';

type Props = {
  latitude: string;
  longitude: string;
  onChange: (latitude: string, longitude: string) => void;
};

const coordinates = (latitude: string, longitude: string): L.LatLngExpression | null => {
  if (!latitude.trim() || !longitude.trim()) return null;
  const lat = Number(latitude), lng = Number(longitude);
  return Number.isFinite(lat) && Number.isFinite(lng) && Math.abs(lat) <= 90 && Math.abs(lng) <= 180 ? [lat, lng] : null;
};

export default function EventLocationPicker({ latitude, longitude, onChange }: Props) {
  const element = useRef<HTMLDivElement>(null);
  const map = useRef<L.Map | null>(null);
  const marker = useRef<L.CircleMarker | null>(null);
  const onChangeRef = useRef(onChange);
  onChangeRef.current = onChange;

  useEffect(() => {
    if (!element.current) return;
    const initial = coordinates(latitude, longitude);
    const instance = L.map(element.current, { scrollWheelZoom: false }).setView(initial || [-16.5, -64.7], initial ? 15 : 5);
    map.current = instance;
    L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png', {
      maxZoom: 19,
      attribution: '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors',
    }).addTo(instance);
    instance.on('click', (ev: L.LeafletMouseEvent) => onChangeRef.current(ev.latlng.lat.toFixed(6), ev.latlng.lng.toFixed(6)));
    const resize = window.setTimeout(() => instance.invalidateSize(), 100);
    return () => { window.clearTimeout(resize); instance.remove(); map.current = null; marker.current = null; };
    // The map is created once; the second effect moves its marker when the form changes.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    if (!map.current) return;
    const point = coordinates(latitude, longitude);
    if (!point) { marker.current?.remove(); marker.current = null; return; }
    if (marker.current) marker.current.setLatLng(point);
    else marker.current = L.circleMarker(point, { radius: 9, color: '#fff', weight: 3, fillColor: '#7c5cfc', fillOpacity: 1 }).addTo(map.current);
    // Al encontrar el lugar (por enlace o clic), el mapa se acerca para poder afinar el punto.
    map.current.flyTo(point, Math.max(map.current.getZoom(), 16), { duration: 0.8 });
  }, [latitude, longitude]);

  return <div ref={element} className="event-map event-location-picker" role="application" aria-label="Mapa para seleccionar el recinto" />;
}
