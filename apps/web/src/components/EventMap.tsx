import { useEffect, useRef } from 'react';
import * as L from 'leaflet';
import 'leaflet/dist/leaflet.css';

export default function EventMap({ latitude, longitude, name, color }: { latitude: number; longitude: number; name: string; color?: string | null }) {
  const element = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!element.current) return;
    const map = L.map(element.current, { scrollWheelZoom: false }).setView([latitude, longitude], 15);
    L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png', { maxZoom: 19, attribution: '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors' }).addTo(map);
    const validColor = /^#[0-9a-f]{6}$/i.test(color || '') ? color : '#7c5cfc';
    const label = document.createElement('span');
    label.textContent = name;
    L.marker([latitude, longitude], { icon: L.divIcon({ className: 'event-map-pin', html: `<span style="background:${validColor}"></span>`, iconSize: [30, 30], iconAnchor: [15, 30] }) }).addTo(map).bindPopup(label);
    const resize = window.setTimeout(() => map.invalidateSize(), 100);
    return () => { window.clearTimeout(resize); map.remove(); };
  }, [latitude, longitude, name, color]);
  return <div ref={element} className="event-map" role="img" aria-label={`Mapa de ${name}`} />;
}
