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

afterEach(cleanup);

describe('public event routes', () => {
  it.each(['/events', '/eventos'])('opens the event catalog at %s', (path) => {
    render(<MemoryRouter initialEntries={[path]}><App /></MemoryRouter>);
    expect(screen.getByText('Catálogo público')).toBeTruthy();
  });

  it.each(['/events/123', '/eventos/123'])('opens the selected event at %s', (path) => {
    render(<MemoryRouter initialEntries={[path]}><App /></MemoryRouter>);
    expect(screen.getByText('Detalle del evento')).toBeTruthy();
  });
});
