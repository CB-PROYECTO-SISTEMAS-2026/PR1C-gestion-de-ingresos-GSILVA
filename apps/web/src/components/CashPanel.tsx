import { useState, type FormEvent } from 'react';
import { Calculator, Minus, Pencil, Plus, Vault } from 'lucide-react';
import { toast } from 'sonner';
import { bob, dateTimeShort, errorText, STATUS_LABEL, STATUS_TONE, useCloseCash, useMyCash, useSetCashFloat } from '../api/ops';
import { Button, Callout, Field, Pill, Skeleton, TextAreaField } from './ui';
import { useConfirm } from './confirm';

const moneyPattern = /^\d{1,7}(\.\d{1,2})?$/;
/** Billetes y monedas de Bolivia en circulación. */
const DENOMINATIONS = [200, 100, 50, 20, 10, 5, 2, 1, 0.5, 0.2, 0.1];

/**
 * Arqueo asistido: el operador cuenta cuántos billetes y monedas tiene de cada valor y el total se calcula solo.
 * Evita errores de suma al cerrar la caja; el total se copia como «efectivo contado».
 */
function CashCounter({ onTotal }: { onTotal: (total: string) => void }) {
  const [counts, setCounts] = useState<Record<string, string>>({});
  const total = DENOMINATIONS.reduce((sum, d) => sum + d * (Number(counts[d]) || 0), 0);
  const update = (d: number, value: string) => {
    const next: Record<string, string> = { ...counts, [String(d)]: value.replace(/\D/g, '').slice(0, 5) };
    setCounts(next);
    const sum = DENOMINATIONS.reduce((acc, x) => acc + x * (Number(next[x]) || 0), 0);
    onTotal(sum ? (Math.round(sum * 100) / 100).toFixed(2) : '');
  };
  return <div className="cash-counter">
    <div className="cash-counter-grid">{DENOMINATIONS.map(d => <div key={d} className={`cash-denom${d >= 10 ? ' is-bill' : ''}`}>
      <span className="cash-denom-face">{d >= 1 ? `Bs ${d}` : `${Math.round(d * 100)} ctv`}</span>
      <div className="cash-denom-ctrl"><button type="button" aria-label={`Quitar uno de ${d}`} onClick={() => update(d, String(Math.max(0, (Number(counts[d]) || 0) - 1)))}><Minus size={14} /></button><input inputMode="numeric" value={counts[d] ?? ''} placeholder="0" onChange={e => update(d, e.target.value)} aria-label={`Cantidad de ${d >= 1 ? `Bs ${d}` : `${Math.round(d * 100)} centavos`}`} /><button type="button" aria-label={`Agregar uno de ${d}`} onClick={() => update(d, String((Number(counts[d]) || 0) + 1))}><Plus size={14} /></button></div>
      <small>{bob(d * (Number(counts[d]) || 0))}</small>
    </div>)}</div>
    <div className="cash-counter-total"><span>Total contado</span><b>{bob(total)}</b></div>
  </div>;
}

/** Fondo inicial: efectivo con el que empieza el turno (cambio para recargas o efectivo para pagar devoluciones). */
function FloatForm({ eventId, current, onDone }: { eventId: string; current?: string; onDone?: () => void }) {
  const setFloat = useSetCashFloat(eventId);
  const [value, setValue] = useState(current && Number(current) > 0 ? String(Number(current)) : '');
  const [error, setError] = useState('');
  async function submit(event: FormEvent) {
    event.preventDefault();
    if (!moneyPattern.test(value)) return setError('Ingresa el monto en Bs, por ejemplo 200 o 1500.');
    try { await setFloat.mutateAsync(value); toast.success('Fondo inicial registrado.'); onDone?.(); }
    catch (err) { toast.error(errorText(err)); }
  }
  return <form className="cash-float-form" onSubmit={event => void submit(event)} noValidate>
    <Field label="Fondo inicial (Bs)" inputMode="decimal" value={value} onChange={e => { setValue(e.target.value); setError(''); }} placeholder="Ej. 200" error={error || undefined} hint="Efectivo que recibiste al empezar el turno." />
    <Button type="submit" variant="secondary" busy={setFloat.isPending}>Guardar fondo</Button>
  </form>;
}

/**
 * Turno de caja del operador en el evento. Esperado = fondo inicial + efectivo recibido (recargas) − efectivo entregado
 * (devoluciones y pagos a negocios). El operador cuenta el efectivo y lo declara; la diferencia queda registrada y
 * administración la revisa. Se puede cerrar aunque el horario operativo ya haya terminado.
 */
export default function CashPanel({ eventId }: { eventId: string }) {
  const cash = useMyCash(eventId);
  const close = useCloseCash(eventId);
  const confirm = useConfirm();
  const [declared, setDeclared] = useState('');
  const [notes, setNotes] = useState('');
  const [error, setError] = useState('');
  const [editingFloat, setEditingFloat] = useState(false);
  const [counting, setCounting] = useState(false);
  const open = cash.data?.open;
  const summary = open?.summary;
  const expected = Number(summary?.expected ?? 0);
  const valid = moneyPattern.test(declared);
  const difference = valid ? Math.round((Number(declared) - expected) * 100) / 100 : 0;

  async function submit(event: FormEvent) {
    event.preventDefault();
    setError('');
    if (!valid) return setError('Ingresa el efectivo contado, por ejemplo 3490 o 3490.50.');
    if (difference !== 0 && !notes.trim()) return setError('Hay una diferencia: explica el motivo en las notas.');
    const ok = await confirm({ title: 'Cerrar caja', description: `Declararás ${bob(declared)} frente a ${bob(expected)} esperados (${difference === 0 ? 'sin diferencia' : `diferencia ${bob(difference)}`}). Después del cierre no podrás revertir operaciones de este turno.`, confirmLabel: 'Declarar y cerrar' });
    if (!ok) return;
    try { await close.mutateAsync({ declaredAmount: declared, notes: notes.trim() || undefined }); toast.success('Caja cerrada. Administración revisará la declaración.'); setDeclared(''); setNotes(''); }
    catch (err) { toast.error(errorText(err)); }
  }

  return <section className="s2-panel cash-panel">
    <div className="ds-card-head"><div className="ds-row"><Vault aria-hidden /><h2 style={{ margin: 0 }}>Mi caja</h2></div>{open ? <Pill tone="info">Abierta desde {dateTimeShort(open.opened_at)}</Pill> : <Pill tone="neutral">Sin turno abierto</Pill>}</div>
    {cash.isLoading ? <Skeleton height={120} /> : !open ? <div className="ds-stack">
      <p className="ds-muted" style={{ margin: 0 }}>La caja se abre sola con tu primera operación en efectivo. Si recibiste efectivo para empezar (cambio o fondo para devoluciones), regístralo primero.</p>
      <FloatForm eventId={eventId} />
    </div> : <>
      <div className="cash-lines">
        <div><span>Fondo inicial{!editingFloat && <button type="button" className="cash-edit" onClick={() => setEditingFloat(true)} aria-label="Editar fondo inicial"><Pencil size={13} aria-hidden /></button>}</span><b>{bob(summary!.opening ?? 0)}</b></div>
        {editingFloat && <FloatForm eventId={eventId} current={summary!.opening} onDone={() => setEditingFloat(false)} />}
        <div><span>+ Efectivo recibido · {summary!.counts?.recharges ?? 0} recargas{Number(summary!.detail?.rechargeReversals) ? ` (− ${bob(summary!.detail.rechargeReversals)} revertidas)` : ''}</span><b>{bob(summary!.received)}</b></div>
        <div><span>− Efectivo entregado · {summary!.counts?.refunds ?? 0} devoluciones{summary!.counts?.settlements ? ` y ${summary!.counts.settlements} liquidación(es)` : ''}</span><b>{bob(summary!.delivered)}</b></div>
        <div className="cash-total"><span>Efectivo que debe haber en caja</span><b>{bob(summary!.expected)}</b></div>
      </div>
      <form className="ds-stack" onSubmit={event => void submit(event)} noValidate>
        <div className="ds-between"><b>Arqueo</b><button type="button" className="s2-text" onClick={() => setCounting(!counting)}><Calculator size={14} aria-hidden />{counting ? 'Escribir el total a mano' : 'Contar por billetes y monedas'}</button></div>
        {counting && <CashCounter onTotal={total => { setDeclared(total); setError(''); }} />}
        <Field label="Efectivo contado (Bs)" inputMode="decimal" value={declared} readOnly={counting} onChange={e => { setDeclared(e.target.value.replace(',', '.')); setError(''); }} placeholder={summary!.expected} required error={error && !valid ? error : undefined} hint={counting ? 'Se calcula con el conteo de arriba.' : 'Cuenta todo el efectivo de tu caja, incluido el fondo inicial.'} />
        {valid && <Callout tone={difference === 0 ? 'success' : 'warning'} title={difference === 0 ? 'Sin diferencia' : `Diferencia: ${difference > 0 ? '+' : ''}${bob(difference)}`}>{difference === 0 ? 'Lo contado coincide con lo esperado.' : difference > 0 ? 'Hay más efectivo del esperado.' : 'Falta efectivo respecto a lo esperado.'}</Callout>}
        <TextAreaField label="Notas del cierre" value={notes} onChange={e => { setNotes(e.target.value); setError(''); }} maxLength={1000} hint="Obligatorias si hay diferencia." error={error && valid ? error : undefined} />
        <Button type="submit" busy={close.isPending} disabled={!declared}>Declarar y cerrar caja</Button>
      </form>
    </>}
    {!!cash.data?.history?.length && <><hr className="ds-divider" /><h3 className="cash-history-title">Cierres anteriores</h3><div className="s2-table">{cash.data!.history.map(row => <div key={row.id}><span><b>{dateTimeShort(row.closed_at || row.opened_at)}</b><small>Esperado {bob(row.expected_amount || 0)} · declarado {bob(row.declared_amount || 0)} · diferencia {bob(row.difference || 0)}{row.review_notes ? ` · ${row.review_notes}` : ''}</small></span><Pill tone={STATUS_TONE[row.status]}>{STATUS_LABEL[row.status]}</Pill></div>)}</div></>}
  </section>;
}
