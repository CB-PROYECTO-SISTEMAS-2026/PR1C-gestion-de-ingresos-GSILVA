import { useEffect, useState } from 'react';
import { CheckCircle2, RotateCcw, ScanLine, WalletCards } from 'lucide-react';
import { toast } from 'sonner';
import { ApiError } from '../api/client';
import { useCurrentUser } from '../api/queries';
import { REVERSAL_WINDOW_MS, useRecharge, useResolveRecharge, useReverseRecharge, type RechargeResult, type ResolvedRecharge } from '../api/sprint3';
import AppShell from '../components/AppShell';
import QrScanner from '../components/QrScanner';
import CashPanel from '../components/CashPanel';
import OperationGate from '../components/OperationGate';
import { Button, Callout, EmptyState, PageHeader, Pill } from '../components/ui';
import { addMoney, points } from '../api/format';
import { longDate } from '../api/ops';

const errorMessage = (error: unknown) => error instanceof ApiError ? error.message : 'No se pudo completar la operación.';
const quickAmounts = ['20', '50', '100', '200'];

export default function RechargerPage() {
  const { data: session } = useCurrentUser();
  // El evento de trabajo lo fija la sesión (selección automática por horario o «Cambiar evento»): no hay un segundo selector.
  const event = session?.currentAssignment?.role === 'RECARGADOR' ? session.currentAssignment.events : undefined;
  const eventId = event?.id ?? '';
  const resolve = useResolveRecharge(eventId);
  const recharge = useRecharge(eventId);
  const reverse = useReverseRecharge(eventId);
  const [token, setToken] = useState('');
  const [person, setPerson] = useState<ResolvedRecharge>();
  const [amount, setAmount] = useState('100');
  const [operationKey, setOperationKey] = useState('');
  const [result, setResult] = useState<RechargeResult>();
  const [reversed, setReversed] = useState(false);
  const [seconds, setSeconds] = useState(0);
  function reset() { setToken(''); setPerson(undefined); setResult(undefined); setReversed(false); setOperationKey(''); setAmount('100'); }
  useEffect(() => { reset(); resolve.reset(); recharge.reset(); reverse.reset(); }, [eventId]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => {
    if (!result || reversed) return;
    const tick = () => setSeconds(Math.max(0, Math.ceil((new Date(result.createdAt).getTime() + REVERSAL_WINDOW_MS - Date.now()) / 1000)));
    tick();
    const timer = window.setInterval(tick, 250);
    return () => window.clearInterval(timer);
  }, [result, reversed]);

  async function scan(nextToken: string) {
    setToken(nextToken.trim()); setPerson(undefined); setResult(undefined); setReversed(false); setOperationKey('');
    if (!eventId) return;
    try { setPerson(await resolve.mutateAsync(nextToken.trim())); }
    catch (error) { toast.error(errorMessage(error)); }
  }

  async function confirm() {
    if (!person || !eventId || recharge.isPending) return;
    const key = operationKey || crypto.randomUUID();
    setOperationKey(key);
    try {
      const saved = await recharge.mutateAsync({ token, amount, operationKey: key });
      setResult(saved); toast.success(saved.repeated ? 'Esta recarga ya estaba registrada.' : 'Recarga realizada correctamente.');
    } catch (error) { toast.error(errorMessage(error)); }
  }

  async function undo() {
    if (!result || reverse.isPending || seconds <= 0) return;
    try { await reverse.mutateAsync(result.transactionId); setReversed(true); toast.success('Recarga revertida.'); }
    catch (error) { toast.error(errorMessage(error)); }
  }

  const value = Number(amount);
  const validAmount = /^\d{1,5}(\.\d{1,2})?$/.test(amount) && value > 0 && value <= 10000;
  return <AppShell><div className="s2-page s3-recharger ds-stack">
    <PageHeader eyebrow="OPERACIÓN / RECARGAS" title="Recargar puntos" description={`${event?.name ?? 'Sin evento de trabajo'} · el QR de la entrada o manilla identifica la billetera de este evento.`} />
    {!eventId ? <EmptyState icon={WalletCards} title="No tienes una asignación de recargador" description="Administración debe asignarte a un evento." /> : <OperationGate always={<CashPanel eventId={eventId} />}><div className="s3-recharge-grid">
      <section className="s2-panel"><h2>1. Escanear QR</h2><p>El mismo QR de la entrada o manilla sirve para esta recarga.</p><QrScanner onScan={(value) => void scan(value)} /><label className="s2-field"><span>Código del QR</span><input value={token} onChange={(e) => { setToken(e.target.value); setPerson(undefined); setResult(undefined); }} placeholder="Escanea o pega el código" autoComplete="off" /></label><Button variant="secondary" busy={resolve.isPending} disabled={!token.trim()} onClick={() => void scan(token)}>Verificar QR</Button></section>
      <section className="s2-panel"><h2>2. Confirmar recarga</h2>{!person ? <EmptyState icon={ScanLine} title="Escanea una credencial activa para continuar." /> : <div className="ds-stack">
        <div className="ds-person">{person.photoUrl ? <img src={person.photoUrl} alt={`Foto de ${person.name}`} /> : <span className="ds-avatar-fallback">{person.name[0]}</span>}<div><strong>{person.name}</strong><small>{person.event.name} · {person.ticketType}</small>{person.expiresAt && <small>Puntos válidos hasta el {longDate(person.expiresAt)}</small>}</div></div>
        {person.expired && <Callout tone="danger" title="Puntos vencidos">Este evento ya no admite recargas.</Callout>}
        <div className="s3-balance-line"><span>Saldo actual en este evento</span><b>{points(person.balance)} pts</b></div>
        <div className="s3-quick">{quickAmounts.map((item) => <button type="button" key={item} className={amount === item ? 'selected' : ''} onClick={() => { setAmount(item); setOperationKey(''); }} disabled={!!result}>Bs {item}</button>)}</div>
        <label className="s2-field"><span>Otro monto (Bs)</span><input type="text" inputMode="decimal" value={amount} onChange={(e) => { setAmount(e.target.value); setOperationKey(''); }} disabled={!!result} aria-invalid={!validAmount || undefined} /></label>
        {!result && <><div className="s3-balance-line"><span>Nuevo saldo</span><b>{validAmount ? points(addMoney(person.balance, amount)) : '—'} pts</b></div><Button block size="lg" busy={recharge.isPending} disabled={!validAmount || person.expired} onClick={() => void confirm()}>{`Confirmar recarga de Bs ${amount}`}</Button></>}
        {result && <div className="s3-result"><Callout tone="success" title={`Recarga registrada: +${points(result.amount)} pts`}>Saldo actual: {points(result.balance)} pts. Recibe el efectivo antes de entregar el comprobante.</Callout>{!reversed && seconds > 0 && <Button variant="ghost" busy={reverse.isPending} onClick={() => void undo()}><RotateCcw size={16} aria-hidden />{`Deshacer · ${seconds} s`}</Button>}{reversed && <Pill tone="warning"><CheckCircle2 size={12} aria-hidden /> Recarga revertida.</Pill>}<Button variant="secondary" size="sm" onClick={reset}>Nueva recarga</Button></div>}
      </div>}</section>
    </div></OperationGate>}
  </div></AppShell>;
}
