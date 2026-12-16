import { useCallback, useEffect, useId, useRef, useState, type ComponentPropsWithRef, type InputHTMLAttributes, type ReactNode, type SelectHTMLAttributes, type TextareaHTMLAttributes } from 'react';
import { AlertTriangle, CalendarDays, CheckCircle2, Info, LoaderCircle, OctagonAlert, Upload, type LucideIcon } from 'lucide-react';
import { Link } from 'react-router-dom';
import { ConfirmContext, type ConfirmOptions } from './confirm';

type Variant = 'primary' | 'secondary' | 'ghost' | 'danger' | 'success';
type Size = 'sm' | 'md' | 'lg';

/** Botón del design system. `busy` muestra carga, bloquea el doble envío y anuncia el estado a lectores de pantalla. */
export function Button({ children, busy, variant = 'primary', size = 'md', block, className = '', ...props }: ComponentPropsWithRef<'button'> & { busy?: boolean; variant?: Variant; size?: Size; block?: boolean }) {
  const classes = ['btn', variant === 'primary' ? 'button btn-primary' : `btn-${variant}`, size !== 'md' && `btn-${size}`, block && 'btn-block', className].filter(Boolean).join(' ');
  return <button className={classes} disabled={busy || props.disabled} aria-busy={busy || undefined} {...props}>{busy ? <><LoaderCircle className="spin" size={17} aria-hidden /><span>{typeof children === 'string' ? children : 'Procesando…'}</span></> : children}</button>;
}

type FieldExtras = { label: string; error?: string; hint?: string; required?: boolean };
export function Field({ label, error, hint, required, ...props }: InputHTMLAttributes<HTMLInputElement> & FieldExtras) {
  const id = useId();
  return <label className="field s2-field" htmlFor={props.id ?? id}>
    <span className={required ? 'field-required' : undefined}>{label}</span>
    <input id={props.id ?? id} required={required} aria-invalid={!!error || undefined} aria-describedby={error || hint ? `${id}-help` : undefined} {...props} />
    {error ? <small id={`${id}-help`} className="field-error" role="alert"><AlertTriangle size={13} aria-hidden />{error}</small> : hint && <small id={`${id}-help`} className="field-hint">{hint}</small>}
  </label>;
}
export function SelectField({ label, error, hint, required, children, ...props }: SelectHTMLAttributes<HTMLSelectElement> & FieldExtras & { children: ReactNode }) {
  const id = useId();
  return <label className="s2-field" htmlFor={id}><span className={required ? 'field-required' : undefined}>{label}</span><select id={id} required={required} aria-invalid={!!error || undefined} {...props}>{children}</select>{error ? <small className="field-error" role="alert"><AlertTriangle size={13} aria-hidden />{error}</small> : hint && <small className="field-hint">{hint}</small>}</label>;
}
export function TextAreaField({ label, error, hint, required, ...props }: TextareaHTMLAttributes<HTMLTextAreaElement> & FieldExtras) {
  const id = useId();
  return <label className="s2-field" htmlFor={id}><span className={required ? 'field-required' : undefined}>{label}</span><textarea id={id} required={required} aria-invalid={!!error || undefined} {...props} />{error ? <small className="field-error" role="alert"><AlertTriangle size={13} aria-hidden />{error}</small> : hint && <small className="field-hint">{hint}</small>}</label>;
}

export function FileField({ onChange, preview, label = 'Sube tu fotografía', hint = 'JPEG, PNG o WEBP · máx. 5 MB' }: { onChange: (f: File) => void; preview?: string; label?: string; hint?: string }) {
  return <label className="file-field">{preview ? <img src={preview} alt="Vista previa de la fotografía" /> : <div className="file-placeholder"><Upload aria-hidden /><span>{label}</span><small>{hint}</small></div>}<input type="file" accept="image/jpeg,image/png,image/webp" onChange={e => e.target.files?.[0] && onChange(e.target.files[0])} /></label>;
}

export function State({ type = 'loading', children }: { type?: 'loading' | 'error' | 'empty'; children?: ReactNode }) {
  if (type === 'empty') return <EmptyState title={typeof children === 'string' ? children : 'Sin datos todavía'} />;
  return <div className={`state state-${type}`} role={type === 'error' ? 'alert' : 'status'}>{type === 'loading' ? <><LoaderCircle className="spin" aria-hidden />Cargando…</> : <><OctagonAlert aria-hidden />{children}</>}</div>;
}

export function EmptyState({ title, description, icon: Icon = CalendarDays, action }: { title: string; description?: ReactNode; icon?: LucideIcon; action?: ReactNode }) {
  return <div className="ds-empty"><span className="ds-empty-icon"><Icon size={24} aria-hidden /></span><h3>{title}</h3>{description && <p>{description}</p>}{action}</div>;
}

export function Skeleton({ height = 18, width = '100%' }: { height?: number; width?: number | string }) {
  return <div className="ds-skeleton" style={{ height, width }} aria-hidden />;
}

export function Badge({ children, tone = 'violet' }: { children: ReactNode; tone?: string }) { return <span className={`badge badge-${tone}`}>{children}</span>; }

export type PillTone = 'success' | 'warning' | 'danger' | 'info' | 'neutral' | 'violet';
export function Pill({ children, tone = 'neutral' }: { children: ReactNode; tone?: PillTone }) { return <span className={`ds-pill ${tone}`}>{children}</span>; }

/** Cifra que "rueda" sus dígitos hasta el valor real al aparecer o cambiar; el texto final es exactamente el recibido. */
function Rolling({ value }: { value: string | number }) {
  const text = String(value);
  const [shown, setShown] = useState(text);
  useEffect(() => {
    const still = import.meta.env.MODE === 'test' || typeof window.matchMedia !== 'function' || window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    if (still || !/\d/.test(text) || typeof requestAnimationFrame !== 'function') { setShown(text); return; }
    const chars = [...text];
    const digits = chars.map((c, i) => (/\d/.test(c) ? i : -1)).filter((i) => i >= 0);
    const start = performance.now();
    let raf = 0;
    const tick = (now: number) => {
      const t = (now - start) / 850;
      if (t >= 1) { setShown(text); return; }
      setShown(chars.map((c, i) => {
        const k = digits.indexOf(i);
        if (k < 0) return c;
        return t >= 0.3 + 0.6 * (k / Math.max(1, digits.length - 1)) ? c : String(Math.floor(Math.random() * 10));
      }).join(''));
      raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [text]);
  return <>{shown}</>;
}

export function Stat({ label, value, unit, foot, icon: Icon, tone, href }: { label: string; value: ReactNode; unit?: string; foot?: ReactNode; icon?: LucideIcon; tone?: 'success' | 'warning' | 'danger' | 'info' | 'accent'; href?: string }) {
  const body = <><span className="ds-stat-label">{Icon && <Icon aria-hidden />}{label}</span><strong className="ds-stat-value">{typeof value === 'string' || typeof value === 'number' ? <Rolling value={value} /> : value}{unit && <small>{unit}</small>}</strong>{foot && <span className="ds-stat-foot">{foot}</span>}</>;
  return href ? <Link className={`ds-stat${tone ? ` tone-${tone}` : ''}`} to={href}>{body}</Link> : <div className={`ds-stat${tone ? ` tone-${tone}` : ''}`}>{body}</div>;
}

export function Meter({ value, max, tone }: { value: number; max: number; tone?: 'warning' | 'danger' }) {
  const percent = max > 0 ? Math.min(100, Math.round((value / max) * 100)) : 0;
  return <div className={`ds-meter${tone ? ` ${tone}` : ''}`} role="meter" aria-valuemin={0} aria-valuemax={max} aria-valuenow={value} aria-label={`${percent} %`}><i style={{ width: `${percent}%` }} /></div>;
}

export function Callout({ tone = 'info', title, children }: { tone?: 'info' | 'warning' | 'danger' | 'success'; title?: ReactNode; children?: ReactNode }) {
  const Icon = tone === 'success' ? CheckCircle2 : tone === 'info' ? Info : tone === 'danger' ? OctagonAlert : AlertTriangle;
  return <div className={`ds-callout ${tone === 'info' ? '' : tone}`} role={tone === 'danger' ? 'alert' : 'note'}><Icon size={18} aria-hidden /><div>{title && <strong>{title}</strong>}{children && (title ? <p>{children}</p> : children)}</div></div>;
}

export function PageHeader({ eyebrow, title, description, actions }: { eyebrow: string; title: ReactNode; description?: ReactNode; actions?: ReactNode }) {
  return <header className="s2-heading"><div><span>{eyebrow}</span><h1>{title}</h1>{description && <p>{description}</p>}</div>{actions && <div className="ds-row">{actions}</div>}</header>;
}

/* ---------- Confirmación accesible (reemplaza window.confirm) ---------- */
type Pending = ConfirmOptions & { resolve: (ok: boolean) => void };

export function ConfirmProvider({ children }: { children: ReactNode }) {
  const [pending, setPending] = useState<Pending | null>(null);
  const confirmButton = useRef<HTMLButtonElement>(null);
  const confirm = useCallback((options: ConfirmOptions) => new Promise<boolean>(resolve => setPending({ ...options, resolve })), []);
  const close = (ok: boolean) => { pending?.resolve(ok); setPending(null); };
  useEffect(() => {
    if (!pending) return;
    confirmButton.current?.focus();
    const onKey = (event: KeyboardEvent) => { if (event.key === 'Escape') { pending.resolve(false); setPending(null); } };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [pending]);
  return <ConfirmContext.Provider value={confirm}>{children}{pending && <div className="ds-dialog-backdrop" onClick={() => close(false)}>
    <div className="ds-dialog" role="alertdialog" aria-modal="true" aria-labelledby="ds-dialog-title" onClick={event => event.stopPropagation()}>
      <h2 id="ds-dialog-title">{pending.title}</h2>{pending.description && <p>{pending.description}</p>}
      <div className="ds-dialog-actions"><Button variant="ghost" onClick={() => close(false)}>{pending.cancelLabel || 'Cancelar'}</Button><Button ref={confirmButton} variant={pending.tone === 'danger' ? 'danger' : 'primary'} onClick={() => close(true)}>{pending.confirmLabel || 'Confirmar'}</Button></div>
    </div></div>}</ConfirmContext.Provider>;
}
