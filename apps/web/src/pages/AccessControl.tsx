import { FormEvent, useState } from 'react';
import { CheckCircle2, DoorOpen, LogOut, ScanLine, ShieldAlert, UserRound } from 'lucide-react';
import { toast } from 'sonner';
import { ApiError } from '../api/client';
import { useCurrentUser } from '../api/queries';
import { accessActionLabel as actionLabel, clockTime as time, useAccessEvents, useConfirmAccess, useVerifyAccess, type AccessAction, type AccessOutcome, type AttendeeCard } from '../api/access';
import AppShell from '../components/AppShell';
import QrScanner from '../components/QrScanner';
import { AccessActivityPanel } from '../components/AccessActivityPanel';
import { Badge, Callout, Pill, State } from '../components/ui';
import OperationGate, { useOperation } from '../components/OperationGate';
import { dayLabel, STATUS_LABEL, STATUS_TONE } from '../api/ops';

const networkMessage = (error: unknown) => error instanceof ApiError ? error.message : 'Sin conexión con el servidor. Revisa la red y vuelve a escanear.';

type Step =
  | { kind: 'idle' }
  | { kind: 'verified'; token: string; outcome: AccessOutcome }
  | { kind: 'done'; outcome: AccessOutcome };

export function AccessControlPage() {
  const { data: session } = useCurrentUser();
  const events = useAccessEvents();
  const { canOperate } = useOperation();
  const available = events.data ?? [];
  // El evento de trabajo lo define la sesión; para cambiarlo se usa «Cambiar evento».
  const eventId = available.find((event) => event.id === session?.currentAssignment?.events.id)?.id ?? (available.length === 1 ? available[0].id : undefined);
  const event = available.find((item) => item.id === eventId);
  const [chosenDayId, setChosenDayId] = useState('');
  const days = (event?.event_days ?? []).filter((day) => day.status === 'ACTIVO');
  // La puerta registra SIEMPRE la jornada en curso (lo decide el servidor); los chips solo cambian la actividad consultada.
  const operatingDay = days.find((item) => item.id === event?.currentDayId);
  const dayId = days.some((day) => day.id === chosenDayId) ? chosenDayId : event?.suggestedDayId ?? days[0]?.id ?? '';

  const [mode, setMode] = useState<AccessAction>('ENTRY');
  const [step, setStep] = useState<Step>({ kind: 'idle' });
  const [scannerOpen, setScannerOpen] = useState(false);
  const [manualToken, setManualToken] = useState('');
  const verify = useVerifyAccess(eventId, undefined);
  const confirm = useConfirmAccess(eventId, undefined);
  const busy = verify.isPending || confirm.isPending;

  function reset(reopen: boolean) {
    setStep({ kind: 'idle' });
    setManualToken('');
    verify.reset();
    confirm.reset();
    setScannerOpen(reopen);
  }

  function check(token: string) {
    if (!token || busy) return;
    verify.mutate({ token, action: mode }, {
      onSuccess: (outcome) => setStep({ kind: 'verified', token, outcome }),
      onError: (error) => toast.error(networkMessage(error)),
    });
  }

  function submitManual(e: FormEvent) {
    e.preventDefault();
    check(manualToken.trim());
  }

  function confirmMovement() {
    if (step.kind !== 'verified' || !step.outcome.ok) return;
    confirm.mutate({ token: step.token, action: step.outcome.action }, {
      onSuccess: (outcome) => {
        setStep({ kind: 'done', outcome });
        if (outcome.ok) toast.success(`${actionLabel[outcome.action]} registrada.`);
      },
      onError: (error) => toast.error(networkMessage(error)),
    });
  }

  return <AppShell><div className="s2-page access-page">
    <header className="s2-heading">
      <div>
        <span>SUPERVISIÓN / ENTRADA Y SALIDA</span>
        <h1>Control de puerta</h1>
        <p>{event ? `${event.name} · ${event.location || 'Ubicación por confirmar'}` : 'Selecciona el evento donde estás operando.'}</p>
      </div>
      {event && <Pill tone={STATUS_TONE[event.status] ?? 'neutral'}>{STATUS_LABEL[event.status] ?? event.status}</Pill>}
    </header>

    {events.isLoading ? <State /> : events.isError ? <State type="error">No se pudieron cargar tus eventos. {networkMessage(events.error)}</State>
      : !available.length ? <State type="empty">No tienes una asignación de supervisor de entrada/salida.</State>
      : !eventId ? <State type="empty">Elige tu evento de trabajo en «Cambiar evento».</State>
      : <OperationGate always={!canOperate ? <AccessActivityPanel eventId={eventId} dayId={dayId || undefined} /> : undefined}>
        {operatingDay ? <Callout tone="info" title={`Jornada en operación: ${operatingDay.name || dayLabel(operatingDay.day_date)}`}>Solo se aceptan entradas que incluyen esta jornada. La presencia DENTRO/FUERA es de esta jornada: entrar ayer no cuenta para hoy.</Callout>
          : <Callout tone="warning" title="No hay una jornada en curso">Los movimientos se registran durante cada jornada (con su margen de apertura y cierre).</Callout>}
        {days.length > 1 && <div className="access-days" role="radiogroup" aria-label="Ver actividad de la jornada">{days.map((item) => <button key={item.id} type="button" role="radio" aria-checked={item.id === dayId} className={`day-chip${item.id === dayId ? ' is-active' : ''}`} onClick={() => setChosenDayId(item.id)}><small>{dayLabel(item.day_date)}</small><b>{item.name || 'Jornada'}</b>{item.id === event?.currentDayId && <small>En operación</small>}</button>)}</div>}
        <div className="access-grid">
          <section className="s2-panel access-desk">
            <div className="access-mode" role="radiogroup" aria-label="Operación">
              {(['ENTRY', 'EXIT'] as const).map((value) => <button key={value} type="button" role="radio" aria-checked={mode === value}
                className={mode === value ? `active is-${value.toLowerCase()}` : ''} disabled={busy}
                onClick={() => { setMode(value); reset(false); }}>
                {value === 'ENTRY' ? <DoorOpen size={18} /> : <LogOut size={18} />} Registrar {actionLabel[value].toLowerCase()}
              </button>)}
            </div>

            {step.kind === 'idle' && <div className="access-scan">
              <QrScanner open={scannerOpen} onOpenChange={setScannerOpen} onScan={check} disabled={busy} />
              <form className="access-manual" onSubmit={submitManual}>
                <label className="s2-field"><span>O ingresa el código del QR</span>
                  <input value={manualToken} onChange={(e) => setManualToken(e.target.value)} placeholder="Código leído por un lector externo" autoComplete="off" /></label>
                <button className="button" disabled={busy || !manualToken.trim()}>{verify.isPending ? 'Verificando…' : <><ScanLine size={17} /> Verificar</>}</button>
              </form>
              {verify.isPending && <p className="s2-note" role="status">Consultando la credencial…</p>}
            </div>}

            {step.kind !== 'idle' && <ScanResult step={step} mode={mode} busy={confirm.isPending} onConfirm={confirmMovement} onNext={() => reset(true)} onCancel={() => reset(false)} />}
          </section>

          <AccessActivityPanel eventId={eventId} dayId={dayId || undefined} />
        </div>
      </OperationGate>}
  </div></AppShell>;
}

function ScanResult({ step, mode, busy, onConfirm, onNext, onCancel }: { step: Exclude<Step, { kind: 'idle' }>; mode: AccessAction; busy: boolean; onConfirm: () => void; onNext: () => void; onCancel: () => void }) {
  const { outcome } = step;
  const done = step.kind === 'done';
  const tone = !outcome.ok ? 'denied' : done ? 'success' : 'pending';
  const title = !outcome.ok
    ? (outcome.action === 'ENTRY' ? 'Acceso denegado' : 'Salida denegada')
    : done ? `${actionLabel[outcome.action]} registrada` : `Verifica la identidad antes de confirmar la ${actionLabel[mode].toLowerCase()}`;
  return <div className={`access-result is-${tone}`} aria-live="assertive">
    <header>
      {tone === 'denied' ? <ShieldAlert /> : tone === 'success' ? <CheckCircle2 /> : <UserRound />}
      <div><strong>{title}</strong>{!outcome.ok && <p>{outcome.message}</p>}</div>
    </header>
    {outcome.attendee && <AttendeeSheet attendee={outcome.attendee} />}
    <div className="access-actions">
      {!done && outcome.ok && <>
        <button type="button" className={`button access-confirm is-${outcome.action.toLowerCase()}`} disabled={busy} onClick={onConfirm}>
          {busy ? 'Registrando…' : `Confirmar ${actionLabel[outcome.action].toLowerCase()}`}
        </button>
        <button type="button" className="s2-outline" disabled={busy} onClick={onCancel}>No coincide · cancelar</button>
      </>}
      {(done || !outcome.ok) && <button type="button" className="button" onClick={onNext}><ScanLine size={17} /> Escanear siguiente</button>}
    </div>
  </div>;
}

function AttendeeSheet({ attendee }: { attendee: AttendeeCard }) {
  const { user, ticket, credential, presence, lastMovement } = attendee;
  return <div className="attendee-sheet">
    <div className="attendee-photo">{user?.photoUrl ? <img src={user.photoUrl} alt={`Fotografía de ${user.firstName} ${user.lastName}`} /> : <span>Sin fotografía</span>}</div>
    <dl>
      <div><dt>Asistente</dt><dd>{user ? `${user.firstName} ${user.lastName}` : 'Entrada sin titular registrado'}</dd></div>
      <div><dt>CI / documento</dt><dd>{user?.documentNumber || '—'}</dd></div>
      <div><dt>Evento</dt><dd>{attendee.event.name}</dd></div>
      <div><dt>Entrada</dt><dd>{ticket ? `${ticket.typeName} · #${ticket.id}` : '—'}</dd></div>
      <div><dt>Credencial</dt><dd>{credential.publicCode} · {credential.type === 'PHYSICAL' ? 'Manilla' : 'QR virtual'}</dd></div>
      <div><dt>Estado actual</dt><dd>{presence ? <Badge tone={presence === 'DENTRO' ? 'green' : 'muted'}>{presence}</Badge> : '—'}</dd></div>
      {lastMovement && <div><dt>Último movimiento</dt><dd>{actionLabel[lastMovement.action]} · {time(lastMovement.at)}</dd></div>}
    </dl>
  </div>;
}
