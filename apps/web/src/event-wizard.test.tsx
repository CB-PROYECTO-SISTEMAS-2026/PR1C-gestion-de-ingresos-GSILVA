import { describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { EventWizard } from './pages/EventWizard';

const apiMock = vi.hoisted(() => vi.fn());
vi.mock('./api/client', () => ({ api: apiMock, ApiError: class ApiError extends Error {} }));
vi.mock('./api/queries', () => ({
  useCurrentUser: () => ({ data: { user: { id: '1', globalRole: 'ADMIN', firstName: 'Admin', lastName: 'QA' }, homeRoute: '/admin' } }),
  useLogout: () => ({ mutateAsync: vi.fn() }),
}));

describe('asistente de creación de eventos', () => {
  it('envía un evento físico con límite durante el evento y cupos válidos', async () => {
    apiMock.mockImplementation((path: string, init?: RequestInit) => {
      if (path === '/management/catalogs') return Promise.resolve({ organizations: [{ id: '1', name: 'UMA' }], businesses: [], users: [] });
      if (path === '/management/events' && init?.method === 'POST') return Promise.resolve({ id: '42' });
      throw new Error(`Ruta inesperada: ${path}`);
    });
    render(<QueryClientProvider client={new QueryClient()}><MemoryRouter initialEntries={['/admin/events/new']}><Routes><Route path="/admin/events/new" element={<EventWizard />} /><Route path="/admin/events/:eventId" element={<p>Evento creado</p>} /></Routes></MemoryRouter></QueryClientProvider>);
    await screen.findByRole('option', { name: 'UMA' });
    fireEvent.change(screen.getByLabelText('Nombre del evento'), { target: { value: 'Evento QA' } });
    fireEvent.change(screen.getByLabelText('Ubicación'), { target: { value: 'Auditorio' } });
    fireEvent.change(screen.getByLabelText('Organizador existente'), { target: { value: '1' } });
    fireEvent.change(screen.getByLabelText('Inicio'), { target: { value: '2026-10-21T20:00' } });
    fireEvent.change(screen.getByLabelText('Fin'), { target: { value: '2026-10-21T22:00' } });
    fireEvent.change(screen.getByLabelText('Aforo máximo'), { target: { value: '2' } });
    fireEvent.click(screen.getByRole('button', { name: /Continuar/ }));
    fireEvent.change(screen.getByLabelText('Precio (Bs)'), { target: { value: '10' } });
    fireEvent.change(screen.getByLabelText('Cupo'), { target: { value: '2' } });
    fireEvent.click(screen.getByRole('button', { name: /Continuar/ }));
    fireEvent.change(screen.getByLabelText('Modalidad prevista'), { target: { value: 'PHYSICAL_WRISTBAND' } });
    fireEvent.change(screen.getByLabelText('Límite para manilla física'), { target: { value: '2026-10-21T21:00' } });
    fireEvent.click(screen.getByRole('button', { name: /Continuar/ }));
    fireEvent.click(screen.getByRole('button', { name: /Continuar/ }));
    fireEvent.click(screen.getByRole('button', { name: /Continuar/ }));
    fireEvent.click(screen.getByRole('button', { name: /Confirmar y crear/ }));
    await waitFor(() => expect(apiMock).toHaveBeenCalledWith('/management/events', expect.objectContaining({ method: 'POST' })));
    await screen.findByText('Evento creado');
    const call = apiMock.mock.calls.find(([path, init]) => path === '/management/events' && init?.method === 'POST');
    const body = JSON.parse(call![1].body as string);
    expect(body).toMatchObject({ name: 'Evento QA', organizationId: '1', maxCapacity: 2, accessMode: 'PHYSICAL_WRISTBAND', ticketTypes: [{ name: 'General', price: 10, quota: 2 }] });
    expect(new Date(body.wristbandCutoffAt).getTime()).toBeGreaterThan(new Date(body.startAt).getTime());
    expect(new Date(body.wristbandCutoffAt).getTime()).toBeLessThan(new Date(body.endAt).getTime());
  });
});
