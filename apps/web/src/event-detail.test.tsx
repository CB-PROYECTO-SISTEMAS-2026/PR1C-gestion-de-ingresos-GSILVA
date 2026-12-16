import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, render, screen } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import EventCard from './components/EventCard';
import { EventDetail } from './pages/Events';
import type { PublicEvent } from './api/types';

const state = vi.hoisted(() => ({ event: undefined as PublicEvent | undefined }));
vi.mock('./api/queries', () => ({ usePublicEvent: () => ({ data: state.event, isLoading: false, isError: false }), usePublicEvents: () => ({ data: [], isLoading: false, isError: false }), useCurrentUser: () => ({ data: undefined }) }));
vi.mock('./components/PublicNav', () => ({ default: () => <nav>QPass</nav> }));
vi.mock('./components/EventMap', () => ({ default: ({ latitude, longitude }: { latitude: number; longitude: number }) => <div data-testid="event-map" data-location={`${latitude},${longitude}`} /> }));

const event: PublicEvent = { id: '1', name: 'Festival QPass', start_at: '2027-01-03T18:00:00.000Z', end_at: '2027-01-04T02:00:00.000Z', location: 'Cochabamba', venue_name: 'Recinto central', address: 'Avenida Central 100', latitude: '-17.3900000', longitude: '-66.1600000', primary_color: '#dd1155', accent_color: '#22ccdd', max_capacity: 100, access_mode: 'VIRTUAL_QR', status: 'PROGRAMADO', organizations: { id: '2', name: 'Organización QPass' }, media_assets_events_logo_asset_idTomedia_assets: { url: 'https://example.test/logo.png', mime_type: 'image/png' }, media_assets_events_banner_asset_idTomedia_assets: { url: 'https://example.test/banner.png', mime_type: 'image/png' } };

function detail() { return render(<MemoryRouter initialEntries={['/events/1']}><Routes><Route path="/events/:id" element={<EventDetail />} /></Routes></MemoryRouter>); }

describe('detalle y marca del evento', () => {
  afterEach(cleanup);

  it('muestra logo, colores, mapa con marcador y ruta externa con coordenadas', async () => {
    state.event = event;
    detail();
    expect(await screen.findByTestId('event-map')).toHaveProperty('dataset', expect.objectContaining({ location: '-17.39,-66.16' }));
    expect(screen.getByAltText('Logo de Festival QPass')).toBeTruthy();
    expect(screen.getAllByText('Recinto central').length).toBeGreaterThan(0);
    expect(screen.getByRole('link', { name: 'Cómo llegar' }).getAttribute('href')).toContain('-17.39%2C-66.16');
    expect(document.querySelector('.themed-event')?.getAttribute('style')).toContain('--event-primary: #dd1155');
    cleanup();
    render(<MemoryRouter><EventCard event={event} /></MemoryRouter>);
    expect(document.querySelector('.ev-logo img')).not.toBeNull();
    expect(document.querySelector('.ev-card')?.getAttribute('style')).toContain('--event-primary: #dd1155');
  });

  it('mantiene visible un evento antiguo sin coordenadas ni branding', () => {
    state.event = { ...event, latitude: null, longitude: null, primary_color: null, accent_color: null, media_assets_events_logo_asset_idTomedia_assets: undefined };
    detail();
    expect(screen.queryByTestId('event-map')).toBeNull();
    expect(screen.getByText(/El mapa estará disponible/)).toBeTruthy();
    expect(screen.queryByRole('link', { name: 'Cómo llegar' })).toBeNull();
    expect(screen.getAllByText('Avenida Central 100').length).toBeGreaterThan(0);
    expect(document.querySelector('.themed-event')?.getAttribute('style')).toContain('--event-primary: #7c5cfc');
  });
});
