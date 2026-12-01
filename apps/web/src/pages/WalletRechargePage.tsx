import { useMutation } from '@tanstack/react-query';
import { useState } from 'react';
import type { FormEvent } from 'react';
import { toast } from 'sonner';
import { useCurrentUser } from '../api/queries';
import { api } from '../api/client';
import AppShell from '../components/AppShell';
import { Button, Field, State } from '../components/ui';

type RechargeResult = { duplicate: boolean; transactionId: string; user: { firstName: string; lastName: string }; amount: string };

export default function WalletRechargePage() {
  const session = useCurrentUser();
  const eventId = session.data?.currentAssignment?.events.id;
  const [token, setToken] = useState('');
  const [preset, setPreset] = useState('50');
  const [customAmount, setCustomAmount] = useState('');
  const [result, setResult] = useState<RechargeResult | null>(null);
  const recharge = useMutation({ mutationFn: (input: { token: string; amount: string; requestId: string }) => api<RechargeResult>(`/recharger/events/${eventId}/recharge`, { method: 'POST', body: JSON.stringify(input) }), onSuccess: (data) => { setResult(data); setToken(''); toast.success(data.duplicate ? 'Esta recarga ya había sido registrada.' : 'Recarga registrada.'); }, onError: (error: Error) => { setResult(null); toast.error(error.message || 'No se pudo registrar la recarga.'); } });
  const amount = preset === 'custom' ? customAmount : preset;

  async function submit(event: FormEvent) {
    event.preventDefault();
    if (!eventId) return toast.error('No hay un evento activo en tu asignación.');
    if (!token.trim()) return toast.error('Escanea el QR del usuario.');
    if (!amount || Number(amount) <= 0) return toast.error('Ingresa un monto válido.');
    await recharge.mutateAsync({ token: token.trim(), amount, requestId: crypto.randomUUID() });
  }

  if (session.isLoading) return <AppShell><State /></AppShell>;
  return <AppShell><main className="my-tickets-page"><header><span>OPERACIÓN DEL EVENTO</span><h1>Recarga mediante QR</h1><p>Escanea el mismo QR del usuario, elige el monto y registra el abono en su billetera.</p></header>
    {!eventId ? <State type="error">Selecciona una asignación de Recargador para abrir este flujo.</State> : <form onSubmit={submit} className="auth-form" style={{ maxWidth: 560 }}>
      <Field label="QR del usuario" required autoFocus value={token} onChange={(event) => setToken(event.target.value)} placeholder="Escanea el QR con el lector conectado" />
      <fieldset><legend>Monto de recarga (Bs)</legend><div className="form-grid">{['50', '100', '200', 'custom'].map(value => <label className="check" key={value}><input type="radio" name="amount" checked={preset === value} onChange={() => setPreset(value)} /><span>{value === 'custom' ? 'Personalizado' : `Bs ${value}`}</span></label>)}</div></fieldset>
      {preset === 'custom' && <Field label="Monto personalizado" type="number" min="0.01" step="0.01" required value={customAmount} onChange={(event) => setCustomAmount(event.target.value)} placeholder="0.00" />}
      <Button type="submit" busy={recharge.isPending}>Registrar recarga</Button>
      {result && <div className="success-box"><p>Beneficiario: <strong>{result.user.firstName} {result.user.lastName}</strong></p><p>Recarga: <strong>Bs {result.amount}</strong></p><small>Movimiento #{result.transactionId}{result.duplicate ? ' · ya estaba registrado' : ''}</small></div>}
    </form>}
  </main></AppShell>;
}
