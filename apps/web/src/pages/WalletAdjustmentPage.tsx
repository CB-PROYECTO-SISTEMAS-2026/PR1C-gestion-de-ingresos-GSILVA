import { useMutation } from '@tanstack/react-query';
import { FormEvent, useState } from 'react';
import { toast } from 'sonner';
import { api } from '../api/client';
import AppShell from '../components/AppShell';
import { Button, Field } from '../components/ui';

type Adjustment = { transaction: { id: string; amount: string; reason: string; status: string } };
export default function WalletAdjustmentPage() {
  const [userId, setUserId] = useState('');
  const [direction, setDirection] = useState<'CREDITO' | 'DEBITO'>('CREDITO');
  const [amount, setAmount] = useState('');
  const [reason, setReason] = useState('');
  const [done, setDone] = useState<Adjustment | null>(null);
  const adjustment = useMutation({ mutationFn: () => api<Adjustment>('/admin/wallet/adjustments', { method: 'POST', body: JSON.stringify({ userId: Number(userId), direction, amount: Number(amount), reason }) }), onSuccess: (data) => { setDone(data); setAmount(''); setReason(''); toast.success('Ajuste registrado en la billetera.'); }, onError: (error: Error) => toast.error(error.message || 'No se pudo registrar el ajuste.') });
  function submit(event: FormEvent) { event.preventDefault(); setDone(null); adjustment.mutate(); }
  return <AppShell><main className="my-tickets-page"><header><span>ADMINISTRACIÓN</span><h1>Ajuste de saldo</h1><p>Registra un crédito o débito con motivo obligatorio. El ajuste conserva el actor y el historial contable.</p></header>
    <form className="auth-form" style={{ maxWidth: 560 }} onSubmit={submit}>
      <Field label="ID del usuario" type="number" min="1" step="1" required value={userId} onChange={event => setUserId(event.target.value)} />
      <fieldset><legend>Tipo de ajuste</legend><div className="form-grid"><label className="check"><input type="radio" checked={direction === 'CREDITO'} onChange={() => setDirection('CREDITO')} /><span>Aumentar saldo</span></label><label className="check"><input type="radio" checked={direction === 'DEBITO'} onChange={() => setDirection('DEBITO')} /><span>Reducir saldo</span></label></div></fieldset>
      <Field label="Monto (Bs)" type="number" min="0.01" max="1000000" step="0.01" required value={amount} onChange={event => setAmount(event.target.value)} />
      <label className="field"><span>Motivo obligatorio</span><textarea required minLength={3} maxLength={255} value={reason} onChange={event => setReason(event.target.value)} /></label>
      <Button type="submit" busy={adjustment.isPending}>Registrar ajuste</Button>
      {done && <div className="success-box"><p>Ajuste #{done.transaction.id} registrado.</p><p>Movimiento: Bs {done.transaction.amount} · {done.transaction.status}</p><small>{done.transaction.reason}</small></div>}
    </form>
  </main></AppShell>;
}
