import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { MemoryRouter, useLocation } from 'react-router-dom';
import AppShell from './AppShell';

const { logout } = vi.hoisted(() => ({ logout: vi.fn() }));

vi.mock('../api/queries', () => ({
  useCurrentUser: () => ({ data: { user: { firstName: 'Ana', lastName: 'Pérez', globalRole: 'USER' }, homeRoute: '/app', currentAssignment: null } }),
  useLogout: () => ({ mutateAsync: logout }),
}));

function CurrentPath() {
  return <output data-testid="path">{useLocation().pathname}</output>;
}

afterEach(() => {
  cleanup();
  logout.mockReset();
});

describe('authenticated session shell', () => {
  it('closes the server session before navigating to login', async () => {
    logout.mockResolvedValue({ message: 'Sesión cerrada correctamente.' });

    render(
      <MemoryRouter initialEntries={['/app']}>
        <AppShell><p>Contenido autenticado</p></AppShell>
        <CurrentPath />
      </MemoryRouter>,
    );

    fireEvent.click(screen.getByRole('button', { name: /cerrar sesión/i }));

    await waitFor(() => expect(logout).toHaveBeenCalledTimes(1));
    await waitFor(() => expect(screen.getByTestId('path').textContent).toBe('/login'));
  });
});
