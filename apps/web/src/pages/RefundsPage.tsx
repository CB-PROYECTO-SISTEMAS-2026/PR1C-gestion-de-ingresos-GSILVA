import { FormEvent, useEffect, useState } from 'react';
import { useMutation } from '@tanstack/react-query';
import { CheckCircle2, RotateCcw, UserRound } from 'lucide-react';
import { toast } from 'sonner';
import { api } from '../api/client';
import { useCurrentUser } from '../api/queries';
import AppShell from '../components/AppShell';
import { Button, Field } from '../components/ui';

type RefundPreview = { beneficiary: { id: string; firstName: string; lastName: string; photoUrl: string | null }; eventId: string; refundableAmount: string; currency: string };
type RefundResult = { beneficiary: { firstName: string; lastName: string }; amount: string; currency: string; transactionId: string; handedOverInCash: boolean };
type ReversalResult = { transactionId: string; relatedTransactionId: string; amount: string; status: string; balanceRestored: boolean };

export default function RefundsPage() {
  const { data: session } = useCurrentUser();
  const [credential, setCredential] = useState('');
  const [preview, setPreview] = useState<RefundPreview | null>(null);
  const [result, setResult] = useState<RefundResult | null>(null);
  const [reversalResult, setReversalResult] = useState<ReversalResult | null>(null);
  const [cashReceivedBack, setCashReceivedBack] = useState(false);
  const [secondsLeft, setSecondsLeft] = useState(0);
  const scan = useMutation({ mutationFn: () => api<RefundPreview>('/wallet/refunds/preview', { method: 'POST', body: JSON.stringify({ credential }) }), onSuccess: (data) => { setPreview(data); setResult(null); }, onError: (error: Error) => { setPreview(null); toast.error(error.message || 'No se pudo validar la credencial.'); } });
  const refund = useMutation({ mutationFn: () => api<RefundResult>('/wallet/refunds', { method: 'POST', body: JSON.stringify({ credential }) }), onSuccess: (data) => { setResult(data); setPreview(null); setCredential(''); setCashReceivedBack(false); setSecondsLeft(30); toast.success('Devolución registrada. Entrega el efectivo al beneficiario.'); }, onError: (error: Error) => toast.error(error.message || 'No se pudo registrar la devolución.') });
  const reverse = useMutation({ mutationFn: (transactionId: string) => api<ReversalResult>(`/wallet/refunds/transactions/${transactionId}/reverse`, { method: 'POST', body: JSON.stringify({ cashReceivedBack }) }), onSuccess: (data) => { setReversalResult(data); setResult(null); setSecondsLeft(0); setCashReceivedBack(false); toast.success('Devolución revertida; el saldo fue restaurado.'); }, onError: (error: Error) => toast.error(error.message || 'No se pudo revertir la devolución.') });
  useEffect(() => {
    if (!result || secondsLeft <= 0) return;
    const timer = window.setTimeout(() => setSecondsLeft((seconds) => Math.max(0, seconds - 1)), 1000);
    return () => window.clearTimeout(timer);
  }, [result, secondsLeft]);
  function submit(event: FormEvent) { event.preventDefault(); setResult(null); scan.mutate(); }

  return <AppShell><main className="my-tickets-page"><header><span>OPERACIÓN · DEVOLUCIONES</span><h1>Devolver saldo en efectivo</h1><p>Evento: {session?.currentAssignment?.events.name || 'Sin evento seleccionado'}. Escanea el QR, verifica la fotografía y confirma solo después de entregar el efectivo.</p></header>
    <form className="auth-form" style={{ maxWidth: 620 }} onSubmit={submit}>
      <Field label="Credencial QR" autoComplete="off" autoFocus required value={credential} onChange={event => { setCredential(event.target.value); setPreview(null); setResult(null); }} />
      <Button type="submit" busy={scan.isPending}><RotateCcw size={17}/> Validar credencial</Button>
      {preview && <section className="success-box" aria-live="polite">
        <h3>Verifica la identidad</h3>
        <div style={{ display: 'flex', gap: 16, alignItems: 'center', margin: '16px 0' }}>
          {preview.beneficiary.photoUrl ? <img src={preview.beneficiary.photoUrl} alt={`Fotografía de ${preview.beneficiary.firstName} ${preview.beneficiary.lastName}`} style={{ width: 88, height: 88, borderRadius: '50%', objectFit: 'cover' }}/> : <UserRound size={48} aria-label="Sin fotografía registrada"/>}
          <div><strong>{preview.beneficiary.firstName} {preview.beneficiary.lastName}</strong><p>Saldo de este evento disponible para devolución</p><strong>Bs {preview.refundableAmount}</strong></div>
        </div>
        {Number(preview.refundableAmount) > 0 ? <Button type="button" busy={refund.isPending} onClick={() => refund.mutate()}><CheckCircle2 size={17}/> Confirmar entrega de efectivo</Button> : <p>No hay saldo disponible para devolver.</p>}
      </section>}
      {result && <div className="success-box" role="status"><h3>Devolución completada</h3><p>Se registró Bs {result.amount} en efectivo para {result.beneficiary.firstName} {result.beneficiary.lastName}.</p><small>Movimiento #{result.transactionId} · saldo del evento actualizado</small>
        {secondsLeft > 0 && <div style={{ marginTop: 16 }}><label className="check"><input type="checkbox" checked={cashReceivedBack} onChange={event => setCashReceivedBack(event.target.checked)}/><span>Confirmo que recuperé físicamente el efectivo entregado.</span></label><Button type="button" busy={reverse.isPending} disabled={!cashReceivedBack} onClick={() => reverse.mutate(result.transactionId)}><RotateCcw size={17}/> Revertir devolución ({secondsLeft}s)</Button></div>}
        {secondsLeft === 0 && <p>El plazo de reversión de 30 segundos terminó.</p>}
      </div>}
      {reversalResult && <div className="success-box" role="status"><h3>Reversión completada</h3><p>Bs {reversalResult.amount} fueron restaurados al saldo del evento.</p><small>Reversión #{reversalResult.transactionId} · devolución #{reversalResult.relatedTransactionId} marcada como revertida</small></div>}
    </form>
  </main></AppShell>;
}
