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
});
