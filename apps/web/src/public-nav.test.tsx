import { describe, expect, it } from 'vitest';
import { fireEvent, render, screen } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import PublicNav from './components/PublicNav';
import { keys } from './api/queries';
import type { Session } from './api/types';

describe('navegación pública y sesión', () => {
  it('conserva la cuenta visible al pasar de la landing a Eventos', () => {
    const client = new QueryClient({ defaultOptions: { queries: { staleTime: Infinity, retry: false } } });
    client.setQueryData<Session>(keys.me, {
      user: { id: '7', firstName: 'Ana', lastName: 'Paz', email: 'ana@example.test', status: 'ACTIVE', globalRole: 'USER' },
      assignments: [], currentAssignment: null, requiresEventSelection: false, homeRoute: '/app', capabilities: { attendeeModules: true },
    });
    render(<QueryClientProvider client={client}><MemoryRouter initialEntries={['/']}><PublicNav /><Routes><Route path="/" element={<p>Landing</p>} /><Route path="/eventos" element={<p>Eventos públicos</p>} /></Routes></MemoryRouter></QueryClientProvider>);
    expect(screen.getByText('Ana')).toBeTruthy();
    fireEvent.click(screen.getByRole('link', { name: 'Eventos' }));
    expect(screen.getByText('Eventos públicos')).toBeTruthy();
    expect(screen.getByRole('link', { name: 'Mi cuenta' })).toBeTruthy();
    expect(screen.getByRole('link', { name: 'Mis entradas' })).toBeTruthy();
  });
});
