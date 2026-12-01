import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { MemoryRouter } from 'react-router-dom';
import App from './App';

vi.mock('./pages/Landing', () => ({ default: () => <div>Landing</div> }));
vi.mock('./pages/Events', () => ({ EventsPage: () => <div>Catálogo</div>, EventDetail: () => <div>Detalle</div> }));
vi.mock('./pages/StaticPages', () => ({ About: () => <div>Nosotros</div>, Contact: () => <div>Contacto</div> }));
vi.mock('./pages/AuthPages', () => ({ Login: () => <div>Iniciar sesión</div>, Forgot: () => <div>Recuperar</div>, Reset: () => <div>Restablecer</div> }));
vi.mock('./components/ProtectedRoute', () => ({ ProtectedRoute: ({ children }: { children: React.ReactNode }) => <>{children}</>, RoleGuard: ({ children }: { children: React.ReactNode }) => <>{children}</> }));
vi.mock('./components/AppShell', () => ({ default: ({ children }: { children: React.ReactNode }) => <>{children}</> }));
vi.mock('@tanstack/react-query', () => ({ useQuery: ({ queryKey }: { queryKey: string[] }) => {
  const event = { id: '5', name: 'Neon Pulse', description: 'Concierto UMA', start_at: '2027-02-01T20:00:00.000Z', end_at: '2027-02-01T23:00:00.000Z', location: 'La Paz', max_capacity: 300, access_mode: 'VIRTUAL_QR', status: 'PROGRAMADO', organizations: { id: '2', name: 'UMA' } };
  return { isLoading: false, isError: false, data: queryKey[0] === 'management-events' ? [event] : event };
}, useQueryClient: () => ({ invalidateQueries: vi.fn() }), useMutation: () => ({ mutate: vi.fn(), isPending: false }) }));

afterEach(cleanup);

describe('listado administrativo de eventos', () => {
  it('lista, busca, filtra y abre un evento para ver sus datos', () => {
    render(<MemoryRouter initialEntries={['/admin/events']}><App /></MemoryRouter>);
    expect(screen.getByText('Neon Pulse')).toBeTruthy();
    expect(screen.getByLabelText('Buscar eventos')).toBeTruthy();
    expect(screen.getByLabelText('Estado')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: /Neon Pulse/ }));
    expect(screen.getByText('Concierto UMA')).toBeTruthy();
    expect(screen.getByText('Organización')).toBeTruthy();
    fireEvent.click(screen.getByRole('link', { name: /Abrir espacio del evento/ }));
    expect(screen.getByText('ESPACIO DEL EVENTO · UMA')).toBeTruthy();
    expect(screen.getByText('CONTEXTO DE ADMINISTRACIÓN')).toBeTruthy();
  });
});
