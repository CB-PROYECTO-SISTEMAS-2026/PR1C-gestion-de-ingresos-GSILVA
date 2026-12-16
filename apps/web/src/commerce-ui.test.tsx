import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import App from './App';
import { keys } from './api/queries';
import type { Session } from './api/types';

const apiMock = vi.hoisted(() => vi.fn());
vi.mock('./pages/Landing', () => ({ default: () => null }));
vi.mock('./api/client', () => ({ api: apiMock, ApiError: class ApiError extends Error {} }));

const token = 'a'.repeat(43);
function setup(path: string, role: 'HELPER' | 'REFUND_OPERATOR') {
  const assignment = { id: '10', role, status: 'ACTIVA', start_date: new Date().toISOString(), events: { id: '1', name: 'Evento QA', start_at: new Date().toISOString(), end_at: new Date().toISOString(), status: 'ACTIVO', access_mode: 'VIRTUAL_QR' } };
  const client = new QueryClient({ defaultOptions: { queries: { staleTime: Infinity, retry: false }, mutations: { retry: false } } });
  client.setQueryData<Session>(keys.me, { user: { id: '2', firstName: 'Operador', lastName: 'QA', email: 'operador@example.test', status: 'ACTIVE', globalRole: 'USER' }, assignments: [assignment], currentAssignment: assignment, requiresEventSelection: false, homeRoute: path, capabilities: { attendeeModules: false } });
  return render(<QueryClientProvider client={client}><MemoryRouter initialEntries={[path]}><App /></MemoryRouter></QueryClientProvider>);
}

describe('Sprint 3: interfaz de cobro y devolución', () => {
  beforeEach(() => apiMock.mockReset());
  afterEach(() => cleanup());

  it('ayudante arma carrito, ve foto/saldo y confirma sin enviar precio desde la UI', async () => {
    apiMock.mockImplementation(async (path?: string) => {
      if (!path) return undefined;
      if (path === '/commerce/stores') return [{ event_id: '1', store_id: '8', events: { name: 'Evento QA' }, stores: { name: 'Bar' } }];
      if (path.endsWith('/products')) return [{ id: '7', name: 'Bebida', description: null, price: '80.00' }];
      if (path.endsWith('/preview')) return { name: 'Ana Rojas', photoUrl: 'https://img.test/ana.jpg', balance: '100.00', total: '80.00', items: [] };
      if (path.endsWith('/sales')) return { saleId: '21', total: '80.00', balance: '20.00', repeated: false };
      throw new Error(path);
    });
    setup('/helper', 'HELPER');
    fireEvent.click(await screen.findByRole('button', { name: 'Agregar Bebida' }, { timeout: 5000 }));
    fireEvent.change(screen.getByLabelText('Código del QR de acceso'), { target: { value: token } });
    fireEvent.click(screen.getByRole('button', { name: 'Verificar QR y saldo' }));
    expect(await screen.findByAltText('Foto de Ana Rojas', {}, { timeout: 5000 })).toBeTruthy();
    fireEvent.click(screen.getByLabelText('Verifiqué visualmente la identidad de la persona.'));
    fireEvent.click(screen.getByRole('button', { name: /Confirmar compra/ }));
    await waitFor(() => expect(screen.getByText(/Venta #21 registrada/)).toBeTruthy());
    const saleCall = apiMock.mock.calls.find(([path]) => path.endsWith('/sales'));
    expect(JSON.parse(saleCall?.[1].body)).toMatchObject({ lines: [{ productId: '7', quantity: 1 }] });
    expect(JSON.parse(saleCall?.[1].body)).not.toHaveProperty('total');
  });

  it('devoluciones muestra foto/saldo y permite deshacer dentro de la ventana', async () => {
    apiMock.mockImplementation(async (path?: string) => {
      if (!path) return undefined;
      if (path.endsWith('/preview')) return { name: 'Ana Rojas', photoUrl: 'https://img.test/ana.jpg', balance: '100.00', pointsPerBob: 1 };
      if (path.endsWith('/reverse')) return { transactionId: '31', balance: '100.00', repeated: false };
      if (path === '/refunds/events/1') return { transactionId: '30', amount: '40.00', balance: '60.00', createdAt: new Date().toISOString(), repeated: false };
      throw new Error(path);
    });
    setup('/refunds', 'REFUND_OPERATOR');
    await screen.findByText('Devolver saldo en efectivo');
    fireEvent.change(screen.getByLabelText('Código del QR de acceso'), { target: { value: token } });
    fireEvent.click(screen.getByRole('button', { name: 'Verificar QR' }));
    expect(await screen.findByAltText('Foto de Ana Rojas', {}, { timeout: 5000 })).toBeTruthy();
    fireEvent.change(screen.getByLabelText('Monto a devolver (Bs)'), { target: { value: '40' } });
    fireEvent.click(screen.getByLabelText('Verifiqué visualmente la identidad y entregaré el efectivo.'));
    fireEvent.click(screen.getByRole('button', { name: /Confirmar devolución/ }));
    await waitFor(() => expect(screen.getByText(/Devolución registrada/)).toBeTruthy());
    fireEvent.click(screen.getByRole('button', { name: /Deshacer/ }));
    await waitFor(() => expect(screen.getByText('Devolución revertida.')).toBeTruthy());
  });
});
