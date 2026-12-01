import { useQuery } from '@tanstack/react-query';
import { ArrowDownLeft, ArrowUpRight, Wallet } from 'lucide-react';
import { api } from '../api/client';
import AppShell from '../components/AppShell';
import { State } from '../components/ui';

type WalletHistory = {
  availableBalance: string;
  history: Array<{ id: string; type: string; amount: string; status: string; reason: string | null; createdAt: string; event: { id: string; name: string } | null; origins: Array<{ id: string; name: string }> }>;
};
const money = (value: string) => new Intl.NumberFormat('es-BO', { style: 'currency', currency: 'BOB' }).format(Number(value));

export default function WalletHistoryPage() {
  const wallet = useQuery({ queryKey: ['wallet-history'], queryFn: () => api<WalletHistory>('/wallet/me') });
  return <AppShell><main className="my-tickets-page">
    <header><span>MI CUENTA</span><h1>Mi billetera</h1><p>Saldo disponible e historial de movimientos.</p></header>
    {wallet.isLoading ? <State /> : wallet.isError ? <State type="error">No se pudo consultar la billetera.</State> : wallet.data ? <>
      <article className="my-ticket-card" style={{ padding: 24, marginBottom: 24 }}><span>SALDO DISPONIBLE</span><h2><Wallet size={22} /> {money(wallet.data.availableBalance)}</h2></article>
      {!wallet.data.history.length ? <State type="empty">Todavía no tienes movimientos.</State> : <div className="my-ticket-grid">{wallet.data.history.map((item) => <article className="my-ticket-card" key={item.id}><div className="my-ticket-body">
        <span>{['RECARGA', 'CREDITO', 'ABONO'].includes(item.type.toUpperCase()) ? <ArrowDownLeft size={15} /> : <ArrowUpRight size={15} />} {item.type}</span>
        <h2>{money(item.amount)}</h2><p>{item.event?.name || item.origins.map(origin => origin.name).join(', ') || 'Movimiento general'}</p>
        <small>{new Intl.DateTimeFormat('es-BO', { dateStyle: 'medium', timeStyle: 'short' }).format(new Date(item.createdAt))} · {item.status}</small>
        {item.reason && <p>{item.reason}</p>}
      </div></article>)}</div>}
    </> : null}
  </main></AppShell>;
}
