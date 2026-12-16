import { useState, type FormEvent } from 'react';
import { toast } from 'sonner';
import { ApiError } from '../api/client';
import { useAdminAdjustment, useAdminWalletUser, useAdminWalletUsers } from '../api/sprint3';
import { State } from '../components/ui';
import { points } from '../api/format';
import { TransactionList } from './Wallet';

export default function AdminWallet({ eventId }: { eventId: string }) {
  const [query, setQuery] = useState('');
  const [userId, setUserId] = useState('');
  const [direction, setDirection] = useState<'ADD' | 'SUBTRACT'>('ADD');
  const [amount, setAmount] = useState('');
  const [reason, setReason] = useState('');
  const [supportCode, setSupportCode] = useState('');
  const users = useAdminWalletUsers(eventId, query);
  const detail = useAdminWalletUser(eventId, userId);
  const adjust = useAdminAdjustment(eventId, userId);
  async function save(event: FormEvent) {
    event.preventDefault();
    try {
      await adjust.mutateAsync({ amount, direction, reason: reason.trim(), supportCode: supportCode.trim() || undefined });
      setAmount(''); setReason(''); setSupportCode(''); toast.success('Ajuste registrado y auditado.');
    } catch (error) { toast.error(error instanceof ApiError ? error.message : 'No se pudo registrar el ajuste.'); }
  }
  return <div className="s3-admin-wallet s2-stack">
    <section className="s2-panel"><h2>Billeteras del evento · Ajustes</h2><p>Los ajustes afectan solo la billetera de este evento. Cada ajuste exige motivo, queda auditado y puede citar el caso de soporte que lo origina.</p>
      <label className="s2-field"><span>Buscar por nombre, correo o CI</span><input value={query} onChange={(e) => { setQuery(e.target.value); setUserId(''); }} placeholder="Escribe al menos 2 caracteres" /></label>
      {users.isLoading && <State />}{users.isError && <State type="error">No se pudo buscar usuarios.</State>}
      {!!users.data?.length && <div className="s3-candidates">{users.data.map((user) => <button type="button" key={user.id} className={userId === user.id ? 'selected' : ''} onClick={() => setUserId(user.id)}><strong>{user.first_name} {user.last_name}</strong><small>{user.email}</small></button>)}</div>}
    </section>
    {userId && <section className="s2-panel">{detail.isLoading ? <State /> : detail.isError || !detail.data ? <State type="error">No se pudo cargar esta billetera.</State> : <>
      <h2>{detail.data.user.first_name} {detail.data.user.last_name}</h2><div className="s3-balance-line"><span>Saldo en este evento</span><b>{points(detail.data.balance)} pts</b></div>{detail.data.expiresAt && <p className="s2-note">{detail.data.expired ? 'Los puntos de este evento ya vencieron: no se admiten ajustes.' : `Los puntos vencen el ${new Date(detail.data.expiresAt).toLocaleDateString('es-BO')}.`}</p>}
      <form onSubmit={(event) => void save(event)} className="s3-adjust-form"><label className="s2-field"><span>Operación</span><select value={direction} onChange={(e) => setDirection(e.target.value as 'ADD' | 'SUBTRACT')}><option value="ADD">Añadir puntos</option><option value="SUBTRACT">Restar puntos</option></select></label><label className="s2-field"><span>Monto en puntos</span><input required inputMode="decimal" value={amount} onChange={(e) => setAmount(e.target.value)} placeholder="50.00" /></label><label className="s2-field"><span>Caso de soporte (opcional)</span><input value={supportCode} onChange={(e) => setSupportCode(e.target.value)} placeholder="SUP-000123" /></label><label className="s2-field s2-wide"><span>Motivo (mínimo 10 caracteres)</span><textarea required minLength={10} maxLength={255} value={reason} onChange={(e) => setReason(e.target.value)} /></label><button type="submit" className="button" disabled={adjust.isPending || reason.trim().length < 10 || !/^\d{1,5}(\.\d{1,2})?$/.test(amount) || Number(amount) <= 0}>{adjust.isPending ? 'Guardando…' : 'Registrar ajuste'}</button></form>
      <h3>Movimientos recientes</h3><TransactionList rows={detail.data.transactions} />
    </>}</section>}
  </div>;
}
