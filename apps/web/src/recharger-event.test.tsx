import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import App from './App';
import { keys } from './api/queries';
import type { Assignment, OperationInfo, Session } from './api/types';

const apiMock = vi.hoisted(() => vi.fn());
vi.mock('./pages/Landing', () => ({ default: () => null }));
vi.mock('./api/client', () => ({ api: apiMock, ApiError: class ApiError extends Error {} }));

const assignment = (id: string, eventId: string, operation: OperationInfo): Assignment => ({
  id, role: 'RECARGADOR', status: 'ACTIVA', start_date: new Date().toISOString(), operation,
  events: { id: eventId, name: `Evento ${eventId}`, start_at: new Date().toISOString(), end_at: new Date(Date.now() + 86_400_000).toISOString(), status: 'ACTIVO', access_mode: 'VIRTUAL_QR' },
});
const session = (current: Assignment): Session => ({
  user: { id: '9', firstName: 'René', lastName: 'Villca', email: 'recharger@example.test', status: 'ACTIVE', globalRole: 'USER' },
  assignments: [current], currentAssignment: current, requiresEventSelection: false,
  homeRoute: '/recharger', capabilities: { attendeeModules: false },
});
function mount(data: Session) {
  const client = new QueryClient({ defaultOptions: { queries: { staleTime: Infinity, retry: false } } });
  client.setQueryData<Session>(keys.me, data);
  apiMock.mockImplementation(async (path: string) => path.startsWith('/cash/') ? { open: null, history: [] } : { name: 'Asistente', event: { id: '2', name: 'Evento 2' }, ticketType: 'General', balance: '0.00' });
  render(<QueryClientProvider client={client}><MemoryRouter initialEntries={['/recharger']}><App /></MemoryRouter></QueryClientProvider>);
}

afterEach(cleanup);

describe('recargas por evento de trabajo', () => {
  it('en horario: recarga en el evento de trabajo de la sesión', async () => {
    const until = new Date(Date.now() + 3 * 3_600_000).toISOString();
    mount(session(assignment('11', '2', { state: 'ACTIVE', message: null, currentUntil: until, nextFrom: null, lastUntil: until, windows: [] })));
    expect(await screen.findByText(/Operación habilitada/)).toBeTruthy();
    fireEvent.change(screen.getByLabelText('Código del QR'), { target: { value: 'a'.repeat(43) } });
    fireEvent.click(screen.getByRole('button', { name: 'Verificar QR' }));
    await waitFor(() => expect(apiMock).toHaveBeenCalledWith('/recharges/events/2/resolve', expect.objectContaining({ method: 'POST' })));
  });

  it('antes de su horario: muestra «Próxima asignación» y no ofrece recargar', async () => {
    const from = new Date(Date.now() + 2 * 86_400_000).toISOString();
    mount(session(assignment('12', '3', { state: 'UPCOMING', message: 'Tus operaciones se habilitarán el 12/11/2026 a las 16:00.', currentUntil: null, nextFrom: from, lastUntil: from, windows: [{ dayId: '1', label: 'Día 1', from, until: from }] })));
    expect((await screen.findAllByText('Próxima asignación')).length).toBeGreaterThan(0);
    expect(screen.getByText('Tus operaciones se habilitarán el 12/11/2026 a las 16:00.')).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'Verificar QR' })).toBeNull();
    // La caja sigue visible: se puede registrar el fondo o cerrar aunque no esté en horario.
    expect(await screen.findByText('Mi caja')).toBeTruthy();
  });
});
