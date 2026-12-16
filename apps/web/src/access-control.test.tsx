import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { AccessControlPage } from './pages/AccessControl';

const { apiMock, ApiErrorMock } = vi.hoisted(() => {
  class ApiErrorMock extends Error {
    constructor(public status: number, message: string, public details?: unknown) { super(message); }
  }
  return { apiMock: vi.fn(), ApiErrorMock };
});
vi.mock('./api/client', () => ({ api: apiMock, ApiError: ApiErrorMock }));
vi.mock('./api/queries', () => {
  const assignment = { id: '7', role: 'SUPERVISOR', scope: 'ACCESOS', status: 'ACTIVA', events: { id: '1', name: 'Neon Pulse' } };
  return {
    useCurrentUser: () => ({ data: { user: { id: '5', globalRole: 'USER', firstName: 'Supervisor', lastName: 'QA' }, assignments: [assignment], currentAssignment: assignment, homeRoute: '/supervisor/access' } }),
    useLogout: () => ({ mutateAsync: vi.fn() }),
  };
});

const event = { id: '1', name: 'Neon Pulse', start_at: '2026-10-10T20:00:00Z', end_at: '2026-10-11T04:00:00Z', location: 'Arena', status: 'ACTIVO', access_mode: 'PHYSICAL_WRISTBAND' };
const attendee = {
  credential: { id: '30', publicCode: 'E1-00001', type: 'PHYSICAL', status: 'ACTIVO' },
  ticket: { id: '9', typeName: 'General', accessMode: 'PHYSICAL', status: 'VALIDA' },
  user: { id: '4', firstName: 'Ana', lastName: 'Rojas', documentNumber: 'CI123', photoUrl: 'https://img.test/ana.jpg' },
  event: { id: '1', name: 'Neon Pulse' }, presence: 'FUERA', lastMovement: null,
};
const activity = { summary: { inside: 0, entries: 0, exits: 0, denied: 0 }, logs: [] };

function routeApi(handlers: Record<string, (init?: RequestInit) => unknown>) {
  apiMock.mockImplementation(async (path: string, init?: RequestInit) => {
    const key = Object.keys(handlers).find((prefix) => path.startsWith(prefix));
    if (!key) throw new Error(`ruta inesperada ${path}`);
    return handlers[key](init);
  });
}

function renderPage() {
  render(<QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}><MemoryRouter><AccessControlPage /></MemoryRouter></QueryClientProvider>);
}

async function scanManually(token = 'a'.repeat(43)) {
  const input = await screen.findByLabelText('O ingresa el código del QR');
  fireEvent.change(input, { target: { value: token } });
  fireEvent.click(screen.getByRole('button', { name: /Verificar/ }));
}

describe('control de puerta', () => {
  beforeEach(() => { apiMock.mockReset(); });
  afterEach(cleanup);

  it('muestra la ficha con foto y CI, y registra la entrada tras confirmar', async () => {
    const movements = vi.fn(() => ({ ok: true, action: 'ENTRY', presence: 'DENTRO', attendee: { ...attendee, presence: 'DENTRO' } }));
    routeApi({
      '/access/events/1/activity': () => activity,
      '/access/events/1/verify': () => ({ ok: true, action: 'ENTRY', presence: 'FUERA', attendee }),
      '/access/events/1/movements': movements,
      '/access/events': () => [event],
    });
    renderPage();
    await scanManually();
    expect(await screen.findByText('Ana Rojas')).toBeTruthy();
    expect(screen.getByText('CI123')).toBeTruthy();
    expect((screen.getByAltText('Fotografía de Ana Rojas') as HTMLImageElement).src).toBe('https://img.test/ana.jpg');
    fireEvent.click(screen.getByRole('button', { name: 'Confirmar entrada' }));
    expect(await screen.findByText('Entrada registrada')).toBeTruthy();
    expect(apiMock).toHaveBeenCalledWith('/access/events/1/movements', expect.objectContaining({ method: 'POST', body: JSON.stringify({ token: 'a'.repeat(43), action: 'ENTRY' }) }));
    expect(movements).toHaveBeenCalledTimes(1);
  });

  it('muestra el rechazo del backend sin ofrecer confirmación', async () => {
    routeApi({
      '/access/events/1/activity': () => activity,
      '/access/events/1/verify': () => ({ ok: false, action: 'ENTRY', code: 'YA_DENTRO', message: 'Acceso denegado: el usuario ya se encuentra dentro del evento.', attendee: { ...attendee, presence: 'DENTRO' } }),
      '/access/events': () => [event],
    });
    renderPage();
    await scanManually();
    expect(await screen.findByText('Acceso denegado')).toBeTruthy();
    expect(screen.getByText('Acceso denegado: el usuario ya se encuentra dentro del evento.')).toBeTruthy();
    expect(screen.queryByRole('button', { name: /Confirmar/ })).toBeNull();
    expect(screen.getByRole('button', { name: /Escanear siguiente/ })).toBeTruthy();
  });

  it('si otro puesto registró el movimiento antes, presenta el 409 como rechazo', async () => {
    routeApi({
      '/access/events/1/activity': () => activity,
      '/access/events/1/verify': () => ({ ok: true, action: 'EXIT', presence: 'DENTRO', attendee: { ...attendee, presence: 'DENTRO' } }),
      '/access/events/1/movements': () => { throw new ApiErrorMock(409, 'Salida denegada: el usuario no se encuentra actualmente dentro del evento.', { code: 'NO_DENTRO' }); },
      '/access/events': () => [event],
    });
    renderPage();
    fireEvent.click(await screen.findByRole('radio', { name: /Registrar salida/ }));
    await scanManually();
    fireEvent.click(await screen.findByRole('button', { name: 'Confirmar salida' }));
    expect(await screen.findByText('Salida denegada')).toBeTruthy();
    expect(screen.getByText('Salida denegada: el usuario no se encuentra actualmente dentro del evento.')).toBeTruthy();
  });

  it('informa cuando la cuenta no tiene asignación de entrada/salida', async () => {
    routeApi({ '/access/events': () => [] });
    renderPage();
    expect(await screen.findByText('No tienes una asignación de supervisor de entrada/salida.')).toBeTruthy();
  });
});
