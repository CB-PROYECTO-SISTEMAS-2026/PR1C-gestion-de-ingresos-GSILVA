import { cleanup, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { MemoryRouter } from 'react-router-dom';
import App from './App';

vi.mock('./pages/Landing', () => ({ default: () => <div>Landing pública</div> }));
vi.mock('./pages/StaticPages', () => ({
  About: () => <div>Nosotros</div>,
  Contact: () => <div>Contacto</div>,
}));
vi.mock('./pages/AuthPages', () => ({ Register: () => <div>Registro de usuario</div> }));
vi.mock('./pages/Dashboards', () => ({ Dashboard: ({ path }: { path: string }) => <div>Dashboard {path}</div> }));
vi.mock('./pages/Profile', () => ({ default: () => <div>Perfil del usuario</div> }));
vi.mock('./pages/EventEditor', () => ({ default: () => <div>Editor de eventos</div> }));
vi.mock('./components/ProtectedRoute', () => ({
  ProtectedRoute: ({ children }: { children: React.ReactNode }) => <>{children}</>,
  RoleGuard: ({ children, path }: { children: React.ReactNode; path: string }) => <div data-role-path={path}>{children}</div>,
}));

afterEach(cleanup);

describe('registration route', () => {
  it('exposes registration without enabling login early', () => {
    render(<MemoryRouter initialEntries={['/register']}><App /></MemoryRouter>);
    expect(screen.getByText('Registro de usuario')).toBeTruthy();
  });

  it('keeps login outside the registration card', () => {
    render(<MemoryRouter initialEntries={['/login']}><App /></MemoryRouter>);
    expect(screen.getByText('Página no encontrada')).toBeTruthy();
  });

  it('opens the user/assistant home behind its role route', () => {
    render(<MemoryRouter initialEntries={['/app']}><App /></MemoryRouter>);
    expect(screen.getByText('Dashboard /app')).toBeTruthy();
    expect(document.querySelector('[data-role-path="/app"]')).toBeTruthy();
  });

  it('opens profile behind authentication', () => {
    render(<MemoryRouter initialEntries={['/profile']}><App /></MemoryRouter>);
    expect(screen.getByText('Perfil del usuario')).toBeTruthy();
  });

  it.each(['/admin/events/new', '/admin/events/42/edit'])('exposes event creation and edit route at %s', (path) => {
    render(<MemoryRouter initialEntries={[path]}><App /></MemoryRouter>);
    expect(screen.getByText('Editor de eventos')).toBeTruthy();
  });
});
