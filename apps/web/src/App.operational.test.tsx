import { cleanup, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { MemoryRouter } from 'react-router-dom';
import App from './App';

vi.mock('./pages/Landing', () => ({ default: () => <div>Landing</div> }));
vi.mock('./pages/Events', () => ({ EventsPage: () => <div>Eventos</div>, EventDetail: () => <div>Detalle</div> }));
vi.mock('./pages/StaticPages', () => ({ About: () => <div>Nosotros</div>, Contact: () => <div>Contacto</div> }));
vi.mock('./pages/AuthPages', () => ({ Forgot: () => <div>Recuperar</div>, Reset: () => <div>Restablecer</div> }));
vi.mock('./pages/Dashboards', () => ({ Dashboard: ({ path }: { path: string }) => <div>Home operativo: {path}</div> }));
vi.mock('./components/ProtectedRoute', () => ({
  ProtectedRoute: ({ children }: { children: React.ReactNode }) => <>{children}</>,
  RoleGuard: ({ children, path }: { children: React.ReactNode; path: string }) => <main data-role-path={path}>{children}</main>,
}));

afterEach(cleanup);

describe('homes operativos por evento', () => {
  it.each(['/organizer', '/supervisor/access', '/supervisor/wristbands', '/recharger', '/business', '/helper', '/refunds'])(
    'abre el home correspondiente en %s', (path) => {
      render(<MemoryRouter initialEntries={[path]}><App /></MemoryRouter>);
      expect(screen.getByText(`Home operativo: ${path}`)).toBeTruthy();
      expect(document.querySelector(`[data-role-path="${path}"]`)).toBeTruthy();
    },
  );
});
