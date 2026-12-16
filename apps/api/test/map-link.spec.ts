import { BadRequestException } from '@nestjs/common';
import { parseMapText, resolveMapLink } from '../src/event-management/map-link';
import { EventManagementService } from '../src/event-management/event-management.service';

describe('ubicación por enlace de Google Maps', () => {
  it('prioriza el pin exacto del lugar sobre el centro del mapa y extrae el nombre', () => {
    const point = parseMapText('https://www.google.com/maps/place/Complejo+Ferial/@-17.3895,-66.1568,17z/data=!3m1!4b1!4m6!3m5!1s0x0:0x0!8m2!3d-17.3891234!4d-66.1561234');
    expect(point).toEqual({ latitude: -17.3891234, longitude: -66.1561234, placeName: 'Complejo Ferial' });
  });
  it('acepta ?q=, query= codificado y coordenadas pegadas', () => {
    expect(parseMapText('https://maps.google.com/?q=-17.39,-66.15')).toMatchObject({ latitude: -17.39, longitude: -66.15 });
    expect(parseMapText('https://www.google.com/maps/search/?api=1&query=-16.4990%2C-68.1193')).toMatchObject({ latitude: -16.499, longitude: -68.1193 });
    expect(parseMapText('-21.5355, -64.7296')).toMatchObject({ latitude: -21.5355, longitude: -64.7296 });
  });
  it('descarta coordenadas fuera de rango o vacías', () => {
    expect(parseMapText('@95.1,-66.1')).toBeNull();
    expect(parseMapText('0.0, 0.0')).toBeNull();
    expect(parseMapText('https://www.google.com/maps')).toBeNull();
  });
  it('rechaza dominios que no son de Google sin hacer peticiones', async () => {
    await expect(resolveMapLink('https://evil.example/maps?q=1')).rejects.toBeInstanceOf(BadRequestException);
    await expect(resolveMapLink('http://maps.google.com/maps')).rejects.toBeInstanceOf(BadRequestException);
    await expect(resolveMapLink('')).rejects.toBeInstanceOf(BadRequestException);
  });
});

describe('fechas de eventos nuevos', () => {
  const service = new EventManagementService({} as any);
  const admin = { user: { id: '1', globalRole: 'ADMIN' } };
  const base = { name: 'QA', newOrganization: { name: 'Org' }, location: 'QA', maxCapacity: 10, accessMode: 'VIRTUAL_QR', ticketTypes: [{ name: 'General', price: 5, quota: 10 }] };
  it('no permite crear un evento que empieza en el pasado', async () => {
    const start = new Date(Date.now() - 2 * 86_400_000);
    await expect(service.create(admin, { ...base, startAt: start.toISOString(), endAt: new Date(start.getTime() + 3_600_000).toISOString() } as any)).rejects.toThrow('no puede estar en el pasado');
  });
  it('no permite que la venta de una entrada termine después del evento', async () => {
    const start = new Date(Date.now() + 5 * 86_400_000), end = new Date(start.getTime() + 4 * 3_600_000);
    await expect(service.create(admin, { ...base, startAt: start.toISOString(), endAt: end.toISOString(), ticketTypes: [{ name: 'General', price: 5, quota: 10, saleEndAt: new Date(end.getTime() + 86_400_000).toISOString() }] } as any)).rejects.toThrow('no puede terminar después del fin del evento');
  });
});
