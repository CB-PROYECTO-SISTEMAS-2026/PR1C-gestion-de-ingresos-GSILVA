import { cleanup, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { MemoryRouter } from 'react-router-dom';
import App from './App';

vi.mock('./pages/Landing', () => ({ default: () => <div>Landing</div> }));
vi.mock('./pages/Events', () => ({ EventsPage: () => <div>Eventos</div>, EventDetail: () => <div>Detalle</div> }));
vi.mock('./pages/StaticPages', () => ({ About: () => <div>Nosotros</div>, Contact: () => <div>Contacto</div> }));
vi.mock('./pages/AuthPages', () => ({ Login: () => <div>Iniciar sesión</div>, Forgot: () => <div>Recuperar</div>, Reset: () => <div>Restablecer</div> }));
vi.mock('./pages/Dashboards', () => ({ Dashboard: ({ path }: { path: string }) => <div>Home operativo: {path}</div> }));
vi.mock('./pages/AccessTransitionPage', () => ({ default: () => <div>Acceso</div> }));
vi.mock('./pages/WalletRechargePage', () => ({ default: () => <div>Recargar</div> }));
vi.mock('./pages/RefundsPage', () => ({ default: () => <div>Devoluciones</div> }));
vi.mock('./components/ProtectedRoute', () => ({
  ProtectedRoute: ({ children }: { children: React.ReactNode }) => <>{children}</>,
  RoleGuard: ({ children, path }: { children: React.ReactNode; path: string }) => <main data-role-path={path}>{children}</main>,
}));

afterEach(cleanup);

describe('homes operativos por evento', () => {
  it.each([
    ['/organizer', 'Home operativo: /organizer'],
    ['/supervisor/access', 'Acceso'],
    ['/supervisor/wristbands', 'Home operativo: /supervisor/wristbands'],
    ['/recharger', 'Recargar'],
    ['/business', 'Home operativo: /business'],
    ['/helper', 'Home operativo: /helper'],
    ['/refunds', 'Devoluciones'],
  ])('abre la pantalla correspondiente en %s', (path, expected) => {
      render(<MemoryRouter initialEntries={[path]}><App /></MemoryRouter>);
      expect(screen.getByText(expected)).toBeTruthy();
      expect(document.querySelector(`[data-role-path="${path}"]`)).toBeTruthy();
  });
});
