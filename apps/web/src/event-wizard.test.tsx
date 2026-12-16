import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import EventWizard from './pages/EventWizard';
import { AdminEvents } from './pages/Sprint2';

const apiMock = vi.hoisted(() => vi.fn());
vi.mock('./api/client', () => ({ api: apiMock, ApiError: class ApiError extends Error {} }));
vi.mock('./api/queries', () => ({
  useCurrentUser: () => ({ data: { user: { id: '1', globalRole: 'ADMIN', firstName: 'Admin', lastName: 'QA' }, homeRoute: '/admin' } }),
  useLogout: () => ({ mutateAsync: vi.fn() }),
}));
// El mapa (Leaflet) no se dibuja en jsdom.
vi.mock('./components/EventLocationPicker', () => ({ default: () => <div>mapa</div> }));

/** AAAA-MM-DDTHH:mm en hora de Bolivia, `days` días desde hoy. */
const boliviaLocal = (days: number, hh: number) => `${new Date(Date.now() - 4 * 3_600_000 + days * 86_400_000).toISOString().slice(0, 10)}T${String(hh).padStart(2, '0')}:00`;
const renderWizard = () => render(<QueryClientProvider client={new QueryClient()}><MemoryRouter initialEntries={['/admin/events/new']}><Routes><Route path="/admin/events/new" element={<EventWizard />} /><Route path="/admin/events/:eventId" element={<p>Evento creado</p>} /></Routes></MemoryRouter></QueryClientProvider>);
const field = (label: RegExp | string) => screen.getByLabelText(label) as HTMLInputElement;

function fillBasics(start: string, end: string) {
  fireEvent.change(screen.getByPlaceholderText(/Festival de Verano/), { target: { value: 'Evento QA' } });
  fireEvent.change(screen.getAllByRole('combobox')[0], { target: { value: '1' } });
  fireEvent.change(screen.getByPlaceholderText('Cochabamba'), { target: { value: 'Cochabamba' } });
  fireEvent.change(screen.getByPlaceholderText('Complejo Ferial Cochabamba'), { target: { value: 'Auditorio Univalle' } });
  fireEvent.change(field(/^Inicio/), { target: { value: start } });
  fireEvent.change(field(/^Fin/), { target: { value: end } });
  fireEvent.change(screen.getByPlaceholderText('Ej. 1200'), { target: { value: '200' } });
}

describe('asistente de creación de eventos', () => {
  afterEach(() => { cleanup(); apiMock.mockReset(); });
  const catalogs = (path: string, init?: RequestInit) => {
    if (path === '/management/catalogs') return Promise.resolve({ organizations: [{ id: '1', name: 'QPass' }], businesses: [], users: [] });
    if (path === '/management/events' && init?.method === 'POST') return Promise.resolve({ id: '42' });
    throw new Error(`Ruta inesperada: ${path}`);
  };

  it('no deja avanzar con una fecha de inicio en el pasado', async () => {
    apiMock.mockImplementation(catalogs);
    renderWizard();
    await screen.findByRole('option', { name: 'QPass' });
    fillBasics(boliviaLocal(-2, 20), boliviaLocal(-2, 23));
    fireEvent.click(screen.getByRole('button', { name: /Continuar/ }));
    expect((await screen.findAllByText(/ya pasó/)).length).toBeGreaterThan(0);
    expect(screen.getByRole('heading', { name: /Datos básicos/ })).toBeTruthy();
  });

  it('crea un evento con manilla física cuyo límite queda antes del inicio', async () => {
    apiMock.mockImplementation(catalogs);
    renderWizard();
    await screen.findByRole('option', { name: 'QPass' });
    fillBasics(boliviaLocal(20, 20), boliviaLocal(20, 23));
    fireEvent.click(screen.getByRole('button', { name: /Continuar/ }));
    fireEvent.change(await screen.findByPlaceholderText('0,00'), { target: { value: '50' } });
    fireEvent.change(screen.getByPlaceholderText('Ej. 500'), { target: { value: '150' } });
    fireEvent.click(screen.getByRole('button', { name: /Continuar/ }));
    fireEvent.click(await screen.findByRole('button', { name: /Manilla física con QR/ }));
    fireEvent.click(screen.getByRole('button', { name: /Continuar/ }));
    fireEvent.click(await screen.findByRole('button', { name: /Continuar/ }));
    fireEvent.click(await screen.findByRole('button', { name: /Continuar/ }));
    fireEvent.click(await screen.findByRole('button', { name: /Confirmar y crear evento/ }));
    await waitFor(() => expect(apiMock).toHaveBeenCalledWith('/management/events', expect.objectContaining({ method: 'POST' })));
    await screen.findByText('Evento creado');
    const call = apiMock.mock.calls.find(([path, init]) => path === '/management/events' && init?.method === 'POST');
    const body = JSON.parse(call![1].body as string);
    expect(body).toMatchObject({ name: 'Evento QA', organizationId: '1', location: 'Cochabamba', venueName: 'Auditorio Univalle', maxCapacity: 200, accessMode: 'PHYSICAL_WRISTBAND', ticketTypes: [{ name: 'General', price: 50, quota: 150 }] });
    expect(new Date(body.wristbandCutoffAt).getTime()).toBeLessThan(new Date(body.startAt).getTime());
    expect(new Date(body.wristbandCutoffAt).getTime()).toBeGreaterThan(Date.now());
  });

  it('la lista de eventos enlaza cada tarjeta a su espacio de trabajo y muestra la ocupación', async () => {
    apiMock.mockImplementation((path: string) => {
      if (path.startsWith('/management/events?')) return Promise.resolve([{ id: '16', name: 'Evento QA', status: 'PROGRAMADO', start_at: '2026-12-31T21:00:00Z', location: 'Univalle', max_capacity: 100, sold: 40, pendingPayments: 2, access_mode: 'VIRTUAL_QR', organizations: { name: 'QPass' } }]);
      throw new Error(`Ruta inesperada: ${path}`);
    });
    render(<QueryClientProvider client={new QueryClient()}><MemoryRouter initialEntries={['/admin/events']}><Routes><Route path="/admin/events" element={<AdminEvents />} /></Routes></MemoryRouter></QueryClientProvider>);
    const card = await screen.findByRole('link', { name: /Evento QA/ });
    expect(card.getAttribute('href')).toBe('/admin/events/16');
    expect(screen.getByText('40 / 100')).toBeTruthy();
    expect(screen.getByText(/2 pago\(s\) por revisar/)).toBeTruthy();
    expect(screen.getByText('QR en el teléfono')).toBeTruthy();
  });
});
