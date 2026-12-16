import { describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { WristbandsPage } from './pages/Credentials';

const apiMock = vi.hoisted(() => vi.fn());
vi.mock('./api/client', () => ({ api: apiMock, ApiError: class ApiError extends Error {} }));
vi.mock('./api/queries', () => {
  const assignment = { id: '7', role: 'SUPERVISOR', scope: 'MANILLAS', status: 'ACTIVA', events: { id: '1', name: 'Evento existente', access_mode: 'VIRTUAL_QR' } };
  return {
    useCurrentUser: () => ({ data: { user: { id: '5', globalRole: 'USER', firstName: 'Supervisora', lastName: 'QA' }, assignments: [assignment], currentAssignment: assignment, homeRoute: '/supervisor/wristbands' } }),
    useLogout: () => ({ mutateAsync: vi.fn() }),
  };
});

describe('búsqueda de manillas', () => {
  it('permite buscar entradas físicas anteriores en un evento que ahora usa QR virtual', async () => {
    apiMock.mockResolvedValue([]);
    render(<QueryClientProvider client={new QueryClient()}><MemoryRouter><WristbandsPage /></MemoryRouter></QueryClientProvider>);
    const search = screen.getByLabelText('Busca por nombre, correo o CI') as HTMLInputElement;
    expect(search.disabled).toBe(false);
    fireEvent.change(search, { target: { value: 'Ana' } });
    await waitFor(() => expect(apiMock).toHaveBeenCalledWith('/management/events/1/wristbands/candidates?q=Ana'));
    await screen.findByText(/No hay entradas físicas aprobadas/);
  });
});
