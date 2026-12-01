import { useQuery } from '@tanstack/react-query';
import { api } from '../api/client';
import AppShell from '../components/AppShell';
import { State } from '../components/ui';

type Report = { event: { name: string }; capacity: number; tickets: number; availableCapacity: number; occupancyPercent: number };
export default function TicketCapacityReportPage() {
  const report = useQuery({ queryKey: ['organizer', 'tickets-capacity'], queryFn: () => api<Report>('/organizer/dashboard/tickets-capacity') });
  return <AppShell><main className="my-tickets-page"><header><span>REPORTE DEL ORGANIZADOR · SOLO LECTURA</span><h1>Tickets y capacidad</h1><p>{report.data?.event.name || 'Resumen del aforo del evento asignado.'}</p></header>
    {report.isLoading ? <State/> : report.isError ? <State type="error">No se pudo cargar el reporte de tickets y capacidad.</State> : report.data && <section className="metrics"><div><span>Capacidad total</span><strong>{report.data.capacity}</strong><small>Aforo registrado</small></div><div><span>Tickets emitidos</span><strong>{report.data.tickets}</strong><small>Entradas registradas</small></div><div><span>Capacidad disponible</span><strong>{report.data.availableCapacity}</strong><small>Calculada a partir de entradas</small></div><div><span>Ocupación</span><strong>{report.data.occupancyPercent}%</strong><small>Tickets sobre capacidad</small></div></section>}
  </main></AppShell>;
}
