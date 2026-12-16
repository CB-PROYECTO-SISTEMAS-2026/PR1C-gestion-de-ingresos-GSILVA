import { useState } from 'react';
import { Link } from 'react-router-dom';
import { ArrowDownLeft, ArrowUpRight, Clock3, Hourglass, ShieldCheck, WalletCards } from 'lucide-react';
import AppShell from '../components/AppShell';
import { Callout, EmptyState, PageHeader, Pill, Skeleton, State } from '../components/ui';
import Showpiece3D from '../components/Showpiece3D';
import { dateTime, points } from '../api/format';
import { eventTheme } from '../api/event-theme';
import { publicImageUrl } from '../api/media-url';
import { longDate, useMyWallets, useWalletMovements, type EventWallet } from '../api/ops';
import type { WalletTransaction } from '../api/sprint3';

const labels: Record<string, string> = { RECARGA: 'Recarga', COMPRA: 'Compra', DEVOLUCION: 'Devolución en efectivo', REVERSION: 'Reversión', AJUSTE: 'Ajuste de administración', EXPIRACION: 'Vencimiento de puntos' };

export function TransactionList({ rows }: { rows: (WalletTransaction & { detail?: string | null })[] }) {
  if (!rows.length) return <EmptyState icon={WalletCards} title="Aún no hay movimientos" description="Las recargas, compras y devoluciones de este evento aparecerán aquí." />;
  return <div className="s3-transaction-list">{rows.map((row) => {
    const positive = Number(row.amount) >= 0;
    return <article className="s3-transaction" key={row.id}>
      <span className={positive ? 's3-icon credit' : 's3-icon debit'} aria-hidden>{positive ? <ArrowDownLeft /> : <ArrowUpRight />}</span>
      <div><strong>{labels[row.type] || row.type}</strong><small>{row.detail ? `${row.detail} · ` : ''}{dateTime(row.created_at)}</small>{row.related_transaction_id && <small>Revierte la operación #{row.related_transaction_id}</small>}</div>
      <b className={positive ? 'credit' : 'debit'}>{positive ? '+' : '−'} {points(String(Math.abs(Number(row.amount))))} pts</b>
    </article>;
  })}</div>;
}

function WalletCard({ wallet, selected, onSelect }: { wallet: EventWallet; selected: boolean; onSelect: () => void }) {
  const logo = wallet.event.media_assets_events_logo_asset_idTomedia_assets?.url;
  const daysLeft = Math.ceil((new Date(wallet.expiresAt).getTime() - Date.now()) / 86_400_000);
  return <button type="button" className={`wallet-card${wallet.expired ? ' is-expired' : ''}${selected ? ' is-selected' : ''}`} style={eventTheme(wallet.event)} onClick={onSelect} aria-pressed={selected}>
    <header>{logo ? <img src={publicImageUrl(logo, 120)} alt="" /> : <WalletCards aria-hidden />}<div><b>{wallet.event.name}</b><small>Billetera exclusiva de este evento</small></div></header>
    <div className="wallet-balance">{points(wallet.balance)}<small>PTS</small></div>
    <footer><span><Clock3 size={14} aria-hidden style={{ verticalAlign: '-2px' }} /> {wallet.expired ? `Venció el ${longDate(wallet.expiresAt)}` : `Vence el ${longDate(wallet.expiresAt)}`}</span>{wallet.expired ? <Pill tone="neutral">Vencida</Pill> : daysLeft <= 7 ? <Pill tone="warning">{daysLeft <= 0 ? 'Vence hoy' : `${daysLeft} días`}</Pill> : <Pill tone="success">Activa</Pill>}</footer>
  </button>;
}

export default function WalletPage() {
  const wallets = useMyWallets();
  const [selectedId, setSelectedId] = useState('');
  const list = wallets.data?.wallets ?? [];
  const selected = list.find(w => w.event.id === selectedId) ?? list[0];
  const movements = useWalletMovements(selected?.event.id);
  return <AppShell><div className="s2-page ds-stack">
    <PageHeader eyebrow="MI CUENTA / BILLETERAS" title="Mis billeteras" description="Cada evento tiene su propia billetera. Los puntos de un evento solo se usan en ese evento y vencen en la fecha indicada." actions={<Showpiece3D kind="coin" className="wallet-coin3d" />} />
    <Callout tone="info" title="Tu QR de acceso es tu medio de pago">El código no contiene saldo: el personal lo escanea y el sistema consulta la billetera del evento. Ningún saldo pasa a otro evento.</Callout>
    {wallets.isLoading ? <div className="wallet-grid"><Skeleton height={230} /><Skeleton height={230} /></div> : wallets.isError ? <State type="error">No se pudieron cargar tus billeteras.</State> : !list.length ? <EmptyState icon={WalletCards} title="Aún no tienes billeteras" description="Cuando tengas una entrada aprobada, verás aquí la billetera de ese evento. Recarga puntos en los puntos autorizados del evento con tu QR de acceso." action={<Link className="button" to="/eventos">Explorar eventos</Link>} /> : <>
      <div className="wallet-grid">{list.map(wallet => <WalletCard key={wallet.event.id} wallet={wallet} selected={wallet.event.id === selected?.event.id} onSelect={() => setSelectedId(wallet.event.id)} />)}</div>
      {selected && <section className="s2-panel" style={eventTheme(selected.event)}>
        <div className="ds-card-head"><div><h2 style={{ margin: 0 }}>Movimientos · {selected.event.name}</h2><small className="ds-muted">≈ Bs {points(String(Number(selected.balance) / (wallets.data?.pointsPerBob || 1)))} · 1 punto = Bs 1</small></div>{selected.expired ? <Pill tone="neutral"><Hourglass size={12} aria-hidden /> Puntos vencidos</Pill> : <Pill tone="success"><ShieldCheck size={12} aria-hidden /> Saldo protegido</Pill>}</div>
        {selected.expired && <Callout tone="warning" title="Esta billetera venció">El saldo restante se registró como vencimiento en el historial. Ya no admite recargas, compras ni devoluciones.</Callout>}
        {movements.isLoading ? <Skeleton height={160} /> : movements.isError ? <State type="error">No se pudo cargar el historial.</State> : <TransactionList rows={movements.data ?? []} />}
      </section>}
    </>}
  </div></AppShell>;
}
