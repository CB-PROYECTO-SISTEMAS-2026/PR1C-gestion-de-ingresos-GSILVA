import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, render, screen } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import AppShell from './components/AppShell';
import { SelectEvent } from './pages/Dashboards';
import PublicNav from './components/PublicNav';
import { AdminRoute, AssignmentRoute, AttendeeRoute } from './components/ProtectedRoute';
import type { Session } from './api/types';

const state = vi.hoisted(() => ({ session: undefined as unknown }));
vi.mock('./api/queries', () => ({
  useCurrentUser: () => ({ data: state.session, isLoading: false }),
  useLogout: () => ({ mutateAsync: vi.fn(), isPending: false }),
  useSelectContext: () => ({ mutateAsync: vi.fn(), isPending: false }),
}));

const assignment = (role: string, scope?: string) => ({ id: '7', role, scope, status: 'ACTIVA', start_date: '2026-10-01', events: { id: '1', name: 'Neon Pulse', start_at: '', end_at: '', status: 'ACTIVO', access_mode: 'PHYSICAL_WRISTBAND' } });
const session = (globalRole: string, homeRoute: string, roles: ReturnType<typeof assignment>[], attendeeModules: boolean): Session => ({
  user: { id: '5', firstName: 'Cuenta', lastName: 'QA', email: 'qa@qpass.dev', status: 'ACTIVE', globalRole },
  assignments: roles, currentAssignment: roles[0] ?? null, requiresEventSelection: false, homeRoute, capabilities: { attendeeModules },
});

const operational: [string, Session][] = [
  ['admin global', session('ADMIN', '/admin', [], false)],
  ['organizador', session('USER', '/organizer', [assignment('ORGANIZER')], false)],
  ['supervisor de accesos', session('USER', '/supervisor/access', [assignment('SUPERVISOR', 'ACCESOS')], false)],
  ['supervisor de manillas', session('USER', '/supervisor/wristbands', [assignment('SUPERVISOR', 'MANILLAS')], false)],
  ['recargador', session('USER', '/recharger', [assignment('RECARGADOR')], false)],
  ['devoluciones', session('USER', '/refunds', [assignment('REFUND_OPERATOR')], false)],
  ['negocio', session('USER', '/business', [assignment('BUSINESS_USER')], false)],
  ['ayudante', session('USER', '/helper', [assignment('HELPER')], false)],
];
const attendee = session('USER', '/app', [], true);

const shell = () => render(<MemoryRouter><AppShell><p>contenido</p></AppShell></MemoryRouter>);

function directVisit(path: string) {
  render(<MemoryRouter initialEntries={[path]}><Routes>
    <Route path="/my-tickets" element={<AttendeeRoute><p>Página de entradas</p></AttendeeRoute>} />
    <Route path="/my-orders" element={<AttendeeRoute><p>Página de compras</p></AttendeeRoute>} />
    <Route path="*" element={<p>Panel del rol</p>} />
  </Routes></MemoryRouter>);
}

describe('navegación según permisos del rol', () => {
  afterEach(cleanup);

  it.each(operational)('%s no ve Mis compras, Mis entradas ni Billetera', (_label, value) => {
    state.session = value;
    shell();
    expect(screen.queryByText('Mis compras')).toBeNull();
    expect(screen.queryByText('Mis entradas')).toBeNull();
    expect(screen.queryByText('Entradas')).toBeNull();
    expect(screen.queryByText('Billetera')).toBeNull();
    expect(document.querySelector(`a[href="${value.homeRoute}"]`)).not.toBeNull();
  });

  it.each(operational)('%s es redirigido al entrar por URL directa', (_label, value) => {
    state.session = value;
    directVisit('/my-tickets');
    expect(screen.getByText('Panel del rol')).toBeTruthy();
    cleanup();
    directVisit('/my-orders');
    expect(screen.queryByText('Página de compras')).toBeNull();
  });

  it('el supervisor conserva sus módulos propios', () => {
    state.session = operational[2][1];
    shell();
    expect(screen.getAllByText('Control de puerta').length).toBeGreaterThan(0);
    expect(screen.queryByText('Asignar manillas')).toBeNull();
  });

  it('el asistente conserva compras, entradas y billetera', () => {
    state.session = attendee;
    shell();
    expect(screen.getByText('Mis compras')).toBeTruthy();
    expect(screen.getByText('Mis entradas')).toBeTruthy();
    expect(screen.getByText('Billetera')).toBeTruthy();
    cleanup();
    directVisit('/my-tickets');
    expect(screen.getByText('Página de entradas')).toBeTruthy();
  });

  it('la navbar pública ofrece el panel en lugar de Mis entradas a cuentas operativas', () => {
    state.session = operational[0][1];
    render(<MemoryRouter><PublicNav /></MemoryRouter>);
    expect(screen.queryByText('Mis entradas')).toBeNull();
    expect(screen.getByText('Mi panel').getAttribute('href')).toBe('/admin');
  });

  it('admin solo ve configuración y no puede abrir operaciones por URL', () => {
    state.session = operational[0][1];
    shell();
    expect(screen.getAllByText('Personal QPass').length).toBeGreaterThan(0);
    expect(screen.getAllByText('Negocios asociados').length).toBeGreaterThan(0);
    expect(screen.queryByText('Control de puerta')).toBeNull();
    expect(screen.queryByText('Asignar manillas')).toBeNull();
    expect(screen.queryByText('Recargar')).toBeNull();
    cleanup();
    render(<MemoryRouter initialEntries={['/supervisor/access']}><Routes><Route path="/supervisor/access" element={<AssignmentRoute role="SUPERVISOR" scope="ACCESOS"><p>Puerta</p></AssignmentRoute>} /><Route path="/admin" element={<p>Panel admin</p>} /></Routes></MemoryRouter>);
    expect(screen.getByText('Panel admin')).toBeTruthy();
  });

  it('el selector laboral no ofrece cuenta personal al personal', () => {
    state.session = operational[4][1];
    render(<MemoryRouter><SelectEvent /></MemoryRouter>);
    expect(screen.getByText('EVENTO DE TRABAJO')).toBeTruthy();
    expect(screen.queryByText('CUENTA PERSONAL')).toBeNull();
    expect(screen.queryByText('Entrar como asistente')).toBeNull();
    expect(screen.getByText('Neon Pulse')).toBeTruthy();
  });

  it('cada sección administrativa tiene su propia página y solo se resalta la elegida', () => {
    state.session = operational[0][1];
    render(<MemoryRouter initialEntries={['/admin/payments']}><AppShell><p>contenido</p></AppShell></MemoryRouter>);
    expect(document.querySelector('a[href="/admin/payments"]')?.classList.contains('active')).toBe(true);
    expect(document.querySelector('a[href="/admin/businesses"]')?.classList.contains('active')).toBe(false);
    expect(document.querySelector('a[href="/admin/events"]')?.classList.contains('active')).toBe(false);
    // Ninguna entrada del menú reabre la lista de eventos con otro título.
    expect(document.querySelector('a[href^="/admin/events?tab="]')).toBeNull();
    expect(document.querySelector('a[href="/admin/reports"]')).toBeTruthy();
  });

  it('negocio y ayudante no pueden abrir administración ni módulos ajenos', () => {
    state.session = operational[6][1];
    shell();
    expect(screen.getAllByText('Tiendas').length).toBeGreaterThan(0);
    expect(screen.getAllByText('Ayudantes').length).toBeGreaterThan(0);
    expect(screen.queryByText('Mis entradas')).toBeNull();
    cleanup();
    render(<MemoryRouter initialEntries={['/admin']}><Routes><Route path="/admin" element={<AdminRoute><p>Admin</p></AdminRoute>} /><Route path="/business" element={<p>Negocio</p>} /></Routes></MemoryRouter>);
    expect(screen.getByText('Negocio')).toBeTruthy();
    cleanup();
    state.session = operational[7][1];
    shell();
    expect(screen.getAllByText('Cobrar').length).toBeGreaterThan(0);
    expect(screen.queryByText('Tiendas')).toBeNull();
  });
});
