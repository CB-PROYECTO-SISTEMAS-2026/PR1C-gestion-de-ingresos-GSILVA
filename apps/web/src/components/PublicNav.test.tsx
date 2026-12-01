import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { MemoryRouter, Route, Routes, useLocation } from 'react-router-dom';
import PublicNav from './PublicNav';

afterEach(cleanup);

function CurrentPath() {
  const location = useLocation();
  return <output data-testid="current-path">{location.pathname}</output>;
}

describe('PublicNav', () => {
  it('navigates between public pages without requesting an authenticated session', () => {
    const fetchSpy = vi.spyOn(globalThis, 'fetch');

    render(
      <MemoryRouter initialEntries={['/']}>
        <Routes>
          <Route path="/" element={<><PublicNav /><CurrentPath /></>} />
          <Route path="/contact" element={<><PublicNav /><CurrentPath /></>} />
        </Routes>
      </MemoryRouter>,
    );

    expect(screen.getByRole('link', { name: 'Nosotros' }).getAttribute('href')).toBe('/about');
    fireEvent.click(screen.getByRole('link', { name: 'Contacto' }));

    expect(screen.getByTestId('current-path').textContent).toBe('/contact');
    expect(fetchSpy).not.toHaveBeenCalled();
    fetchSpy.mockRestore();
  });

  it('opens the responsive menu and closes it after navigation', () => {
    render(
      <MemoryRouter initialEntries={['/']}>
        <Routes>
          <Route path="/" element={<><PublicNav /><CurrentPath /></>} />
          <Route path="/contact" element={<><PublicNav /><CurrentPath /></>} />
        </Routes>
      </MemoryRouter>,
    );

    const toggle = screen.getByRole('button', { name: 'Abrir menú' });
    fireEvent.click(toggle);
    expect(toggle.getAttribute('aria-expanded')).toBe('true');
    expect(screen.getByRole('navigation', { name: 'Navegación pública' }).className).toContain('open');

    fireEvent.click(screen.getByRole('link', { name: 'Contacto' }));
    expect(screen.getByRole('navigation', { name: 'Navegación pública' }).className).toBe('');
  });
});
