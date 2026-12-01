import { cleanup, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { MemoryRouter } from 'react-router-dom';
import App from './App';

vi.mock('./pages/Landing', () => ({ default: () => <div>Landing pública</div> }));
vi.mock('./pages/Events', () => ({
  EventsPage: () => <div>Catálogo público</div>,
  EventDetail: () => <div>Detalle del evento</div>,
}));
vi.mock('./pages/StaticPages', () => ({
  About: () => <div>Nosotros</div>,
  Contact: () => <div>Contacto</div>,
}));
vi.mock('./pages/AuthPages', () => ({
  Login: () => <div>Formulario de inicio de sesión</div>,
  Register: () => <div>Formulario de registro</div>,
}));
vi.mock('./pages/Dashboards', () => ({ Dashboard: ({ path }: { path: string }) => <div>Dashboard {path}</div> }));
vi.mock('./components/ProtectedRoute', () => ({
  ProtectedRoute: ({ children }: { children: React.ReactNode }) => <>{children}</>,
  RoleGuard: ({ children, path }: { children: React.ReactNode; path: string }) => <section data-role-path={path}>{children}</section>,
}));

afterEach(cleanup);

describe('public event detail routes', () => {
  it.each(['/events/123', '/eventos/123'])('opens the selected event at %s', (path) => {
    render(<MemoryRouter initialEntries={[path]}><App /></MemoryRouter>);
    expect(screen.getByText('Detalle del evento')).toBeTruthy();
  });
});

describe('authentication routes', () => {
  it('opens login and registration forms from public routes', () => {
    const { unmount } = render(<MemoryRouter initialEntries={['/login']}><App /></MemoryRouter>);
    expect(screen.getByText('Formulario de inicio de sesión')).toBeTruthy();
    unmount();

    render(<MemoryRouter initialEntries={['/register']}><App /></MemoryRouter>);
    expect(screen.getByText('Formulario de registro')).toBeTruthy();
  });
});

describe('administrator dashboard route', () => {
  it('opens the dashboard through the protected administrator route', () => {
    render(<MemoryRouter initialEntries={['/admin']}><App /></MemoryRouter>);
    expect(screen.getByText('Dashboard /admin')).toBeTruthy();
    expect(document.querySelector('[data-role-path="/admin"]')).toBeTruthy();
  });
});
