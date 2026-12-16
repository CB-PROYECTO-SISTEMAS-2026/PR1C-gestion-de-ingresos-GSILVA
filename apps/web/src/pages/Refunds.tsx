import { useEffect, useState } from 'react';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { Banknote, RotateCcw, ScanLine } from 'lucide-react';
import { toast } from 'sonner';
import { api, ApiError } from '../api/client';
import { points } from '../api/format';
import { useCurrentUser } from '../api/queries';
import AppShell from '../components/AppShell';
import QrScanner from '../components/QrScanner';
import CashPanel from '../components/CashPanel';
import OperationGate from '../components/OperationGate';
import { Button, Callout, EmptyState, PageHeader, Pill } from '../components/ui';
import { REVERSAL_WINDOW_MS } from '../api/sprint3';
import { longDate } from '../api/ops';

type Preview = { name: string; photoUrl: string | null; documentHint?: string | null; balance: string; pointsPerBob: number; expiresAt?: string; expired?: boolean };
type Result = { transactionId: string; amount: string; balance: string; createdAt: string; repeated: boolean };
const error = (value: unknown) => value instanceof ApiError ? value.message : 'No se pudo completar la devolución.';

export default function RefundsPage() {
  const { data: session } = useCurrentUser();
  const qc = useQueryClient();
  const event = session?.currentAssignment?.role === 'REFUND_OPERATOR' ? session.currentAssignment.events : undefined;
  const eventId = event?.id ?? '';
  const [token, setToken] = useState('');
  const [person, setPerson] = useState<Preview>();
  const [amount, setAmount] = useState('');
  const [result, setResult] = useState<Result>();
  const [operationKey, setOperationKey] = useState('');
  const [identityChecked, setIdentityChecked] = useState(false);
  const [reversed, setReversed] = useState(false);
  const [seconds, setSeconds] = useState(0);
  const preview = useMutation({ mutationFn: (value: string) => api<Preview>(`/refunds/events/${eventId}/preview`, { method: 'POST', body: JSON.stringify({ token: value }) }) });
  const refund = useMutation({ mutationFn: (key: string) => api<Result>(`/refunds/events/${eventId}`, { method: 'POST', body: JSON.stringify({ token, amount, operationKey: key }) }), onSuccess: () => { void qc.invalidateQueries({ queryKey: ['wallet'] }); void qc.invalidateQueries({ queryKey: ['cash'] }); } });
  const reverse = useMutation({ mutationFn: (transactionId: string) => api<{ transactionId: string; balance: string; repeated: boolean }>(`/refunds/events/${eventId}/${transactionId}/reverse`, { method: 'POST' }), onSuccess: () => { void qc.invalidateQueries({ queryKey: ['wallet'] }); void qc.invalidateQueries({ queryKey: ['cash'] }); } });
  useEffect(() => {
    if (!result || reversed) return;
    const tick = () => setSeconds(Math.max(0, Math.ceil((new Date(result.createdAt).getTime() + REVERSAL_WINDOW_MS - Date.now()) / 1000)));
    tick(); const timer = window.setInterval(tick, 250); return () => window.clearInterval(timer);
  }, [result, reversed]);
  function reset() { setToken(''); setPerson(undefined); setAmount(''); setResult(undefined); setOperationKey(''); setIdentityChecked(false); setReversed(false); }
  useEffect(() => { reset(); }, [eventId]);
  async function scan(value: string) {
    setToken(value.trim()); setPerson(undefined); setResult(undefined); setOperationKey(''); setIdentityChecked(false);
    if (!eventId) return;
    try { setPerson(await preview.mutateAsync(value.trim())); }
    catch (err) { toast.error(error(err)); }
  }
  async function confirm() {
    if (!person || !identityChecked || refund.isPending) return;
    const key = operationKey || crypto.randomUUID(); setOperationKey(key);
    try { const saved = await refund.mutateAsync(key); setResult(saved); toast.success(saved.repeated ? 'Esta devolución ya estaba registrada.' : 'Devolución registrada. Entrega el efectivo presencialmente.'); }
    catch (err) { toast.error(error(err)); }
  }
  async function undo() {
    if (!result || reverse.isPending || seconds <= 0) return;
    try { await reverse.mutateAsync(result.transactionId); setReversed(true); toast.success('Devolución revertida.'); }
    catch (err) { toast.error(error(err)); }
  }
  const validAmount = /^\d{1,5}(\.\d{1,2})?$/.test(amount) && Number(amount) > 0 && Number(amount) <= Number(person?.balance || 0);
  return <AppShell><div className="s2-page s3-operator ds-stack"><PageHeader eyebrow="OPERACIÓN / DEVOLUCIONES" title="Devolver saldo en efectivo" description={`${event?.name ?? 'Sin evento de trabajo'} · solo se devuelve saldo de la billetera de este evento. Verifica la fotografía antes de entregar dinero.`} />
    {!eventId ? <EmptyState icon={Banknote} title="No tienes una asignación de devoluciones" description="Administración debe asignarte a un evento." /> : <OperationGate always={<CashPanel eventId={eventId} />}>
      <div className="s3-operator-grid"><section className="s2-panel"><h2>1. Escanear QR</h2><QrScanner onScan={value => void scan(value)} /><label className="s2-field"><span>Código del QR de acceso</span><input value={token} onChange={event => { setToken(event.target.value); setPerson(undefined); setResult(undefined); }} autoComplete="off" /></label><Button variant="secondary" busy={preview.isPending} disabled={!token.trim()} onClick={() => void scan(token)}>Verificar QR</Button></section>

        <section className="s2-panel"><h2>2. Verificar y devolver</h2>{!person ? <EmptyState icon={ScanLine} title="Escanea una credencial activa." /> : <div className="ds-stack">
          <div className="ds-person">{person.photoUrl ? <img src={person.photoUrl} alt={`Foto de ${person.name}`} /> : <span className="ds-avatar-fallback">{person.name[0]}</span>}<div><strong>{person.name}</strong>{person.documentHint && <small>CI terminado en {person.documentHint.replace(/•/g, '')}</small>}{person.expiresAt && <small>Puntos válidos hasta el {longDate(person.expiresAt)}</small>}</div></div>
          {!person.photoUrl && <Callout tone="warning">Esta cuenta no tiene fotografía de perfil. Verifica su identidad antes de continuar.</Callout>}
          {person.expired && <Callout tone="danger" title="Puntos vencidos">El saldo venció; no se puede devolver.</Callout>}
          <div className="s3-balance-line"><span>Saldo disponible en este evento</span><b>{points(person.balance)} pts</b></div><p className="ds-muted ds-small">1 punto = Bs {person.pointsPerBob}. El dinero se entrega en persona y descuenta de tu caja.</p>
          <label className="s2-field"><span>Monto a devolver (Bs)</span><input inputMode="decimal" value={amount} disabled={!!result} onChange={event => { setAmount(event.target.value); setOperationKey(''); }} aria-invalid={(!!amount && !validAmount) || undefined} /></label>
          <div className="s3-quick"><button type="button" disabled={!!result || Number(person.balance) <= 0} onClick={() => setAmount(String(Number(person.balance)))}>Todo el saldo</button></div>
          {!result && <><label className="s2-check"><input type="checkbox" checked={identityChecked} onChange={event => setIdentityChecked(event.target.checked)} /> Verifiqué visualmente la identidad y entregaré el efectivo.</label><Button block size="lg" busy={refund.isPending} disabled={!validAmount || !identityChecked || person.expired} onClick={() => void confirm()}>{`Confirmar devolución de Bs ${amount || '0'}`}</Button></>}
          {result && <div className="s3-result"><Callout tone="success" title={`Devolución registrada: −${points(result.amount)} pts`}>Saldo restante: {points(result.balance)} pts. Entrega el efectivo en persona.</Callout>{!reversed && seconds > 0 && <Button variant="ghost" busy={reverse.isPending} onClick={() => void undo()}><RotateCcw size={16} aria-hidden />{`Deshacer · ${seconds} s`}</Button>}{reversed && <Pill tone="warning">Devolución revertida.</Pill>}<Button variant="secondary" size="sm" onClick={reset}>Nueva devolución</Button></div>}
        </div>}</section></div>
      </OperationGate>}
  </div></AppShell>;
}
