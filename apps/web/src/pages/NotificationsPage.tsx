import { useQuery } from '@tanstack/react-query';
import { Bell, CalendarDays } from 'lucide-react';
import { api } from '../api/client';
import AppShell from '../components/AppShell';
import { State } from '../components/ui';

type Notice = { id: string; type: string; title: string; message: string; created_at: string; read_at: string | null };
export default function NotificationsPage() {
  const query = useQuery({ queryKey: ['notifications'], queryFn: () => api<Notice[]>('/notifications/me') });
  return <AppShell><main className="my-tickets-page"><header><span>AVISOS DE TU CUENTA</span><h1>Notificaciones</h1><p>Consulta los avisos sobre tus eventos y el saldo de tu billetera.</p></header>
    {query.isLoading ? <State/> : query.isError ? <State type="error">No se pudieron cargar tus notificaciones.</State> : !query.data?.length ? <State type="empty">Todavía no tienes notificaciones.</State> : <section className="access-history-list">{query.data.map((item) => <article key={item.id}><Bell size={19}/><div><strong>{item.title}</strong><p>{item.message}</p><small><CalendarDays size={13}/> {new Intl.DateTimeFormat('es-BO', { dateStyle: 'medium', timeStyle: 'short' }).format(new Date(item.created_at))}</small></div></article>)}</section>}
  </main></AppShell>;
}
