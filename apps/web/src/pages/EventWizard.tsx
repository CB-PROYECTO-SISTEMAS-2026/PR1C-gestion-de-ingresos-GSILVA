import { useEffect, useMemo, useState, type ReactNode } from 'react';
import { Link, Navigate, useNavigate } from 'react-router-dom';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { toast } from 'sonner';
import { AlertTriangle, ArrowLeft, ArrowRight, CalendarDays, CheckCircle2, ImagePlus, Info, Lightbulb, MapPin, Plus, QrCode, Sparkles, Store, Ticket, Trash2, UserRound, Users, WalletCards, XCircle } from 'lucide-react';
import AppShell from '../components/AppShell';
import EventCard from '../components/EventCard';
import MapLinkField from '../components/MapLinkField';
import { api, ApiError } from '../api/client';
import { useCurrentUser } from '../api/queries';
import { zonedInput, zonedIso } from '../api/tz';
import type { PublicEvent } from '../api/types';

/* ---------------------------------------------------------------------------------------------
   Asistente para crear un evento. Cada paso explica qué se llena y para qué sirve; los errores se
   muestran junto al campo, las fechas no admiten el pasado y una vista previa muestra la tarjeta
   pública tal como la verán los asistentes. Las mismas reglas se vuelven a validar en el servidor.
   --------------------------------------------------------------------------------------------- */
type TicketDraft = { name: string; description: string; price: string; quota: string; days: number[] };
type DayDraft = { date: string; name: string; start: string; end: string; capacity: string };
type Draft = {
  name: string; description: string; organizationId: string; newOrganizationName: string;
  location: string; venueName: string; address: string; latitude: string; longitude: string;
  multiDay: boolean; startAt: string; endAt: string; days: DayDraft[]; maxCapacity: string;
  primaryColor: string; accentColor: string;
  ticketTypes: TicketDraft[];
  accessMode: 'VIRTUAL_QR' | 'PHYSICAL_WRISTBAND'; wristbandCutoffAt: string; pointsExpireAt: string;
  businessIds: string[]; organizerUserId: string;
};
type Catalogs = { organizations: { id: string; name: string }[]; businesses: { id: string; name: string; stores: { id: string; name: string }[] }[]; users: { id: string; first_name: string; last_name: string; email: string; document_number?: string | null; organizationIds?: string[]; isOrganizer?: boolean }[] };
type Errors = Record<string, string>;

const HOUR = 3_600_000, DAY = 86_400_000;
const PALETTES: [string, string, string][] = [['Neón', '#e11d74', '#22d3ee'], ['Violeta QPass', '#7c5cfc', '#25d6e9'], ['Atardecer', '#f97316', '#facc15'], ['Bosque', '#16a34a', '#a3e635'], ['Océano', '#2563eb', '#22d3ee'], ['Gala', '#a78bfa', '#facc15'], ['Fuego', '#dc2626', '#fb923c'], ['Rosa', '#db2777', '#f0abfc']];
const STEPS = [
  { title: 'Información', icon: Info, hint: 'Nombre, lugar, fechas e identidad' },
  { title: 'Entradas', icon: Ticket, hint: 'Tipos, precios y cupos' },
  { title: 'Acceso y puntos', icon: QrCode, hint: 'QR o manilla, vencimiento' },
  { title: 'Negocios', icon: Store, hint: 'Quién vende dentro' },
  { title: 'Organizador', icon: UserRound, hint: 'Representante' },
  { title: 'Revisar', icon: CheckCircle2, hint: 'Confirmar y crear' },
];
const empty: Draft = {
  name: '', description: '', organizationId: '', newOrganizationName: '', location: '', venueName: '', address: '', latitude: '', longitude: '',
  multiDay: false, startAt: '', endAt: '', days: [], maxCapacity: '', primaryColor: '#7c5cfc', accentColor: '#25d6e9',
  ticketTypes: [{ name: 'General', description: '', price: '', quota: '', days: [] }],
  accessMode: 'VIRTUAL_QR', wristbandCutoffAt: '', pointsExpireAt: '', businessIds: [], organizerUserId: '',
};

const nowLocal = () => zonedInput(new Date());
const plusLocal = (local: string, ms: number) => zonedInput(new Date(new Date(`${local}:00-04:00`).getTime() + ms));
const ms = (local: string) => (local ? new Date(`${local.length === 16 ? `${local}:00` : local}-04:00`).getTime() : NaN);
const fmt = (local: string, options: Intl.DateTimeFormatOptions = { weekday: 'short', day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' }) => local ? new Intl.DateTimeFormat('es-BO', { ...options, hourCycle: 'h23', timeZone: 'America/La_Paz' }).format(new Date(ms(local))) : '—';
const money = (v: string | number) => new Intl.NumberFormat('es-BO', { style: 'currency', currency: 'BOB' }).format(Number(v || 0));
const windowOf = (d: Draft) => {
  if (!d.multiDay) return { start: d.startAt, end: d.endAt };
  const valid = d.days.filter(day => day.start && day.end);
  return valid.length ? { start: valid.map(x => x.start).sort()[0], end: valid.map(x => x.end).sort().at(-1)! } : { start: '', end: '' };
};
const blankDay = (date = ''): DayDraft => ({ date, name: '', start: date ? `${date}T18:00` : '', end: date ? `${date}T23:59` : '', capacity: '' });
const upload = async (file: File) => { const f = new FormData(); f.set('file', file); return api<{ id: string; url: string }>('/management/assets', { method: 'POST', body: f }); };

/** Reglas de cada paso. Devuelve un mensaje por campo; vacío = el paso está completo. */
function validate(step: number, d: Draft, files: { logo?: File; banner?: File }): Errors {
  const e: Errors = {};
  const now = Date.now();
  const cap = Number(d.maxCapacity);
  if (step === 0) {
    if (d.name.trim().length < 3) e.name = 'Escribe el nombre del evento (mínimo 3 caracteres).';
    else if (d.name.trim().length > 120) e.name = 'Máximo 120 caracteres.';
    if (!d.location.trim()) e.location = 'Indica la ciudad donde ocurre el evento.';
    if (!d.venueName.trim()) e.venueName = 'Indica el recinto (por ejemplo, «Complejo Ferial»).';
    if (d.description.trim().length > 0 && d.description.trim().length < 20) e.description = 'Cuenta un poco más (mínimo 20 caracteres) o déjala vacía.';
    if (!d.organizationId && !d.newOrganizationName.trim()) e.organization = 'Elige un organizador o registra uno nuevo.';
    if (!Number.isInteger(cap) || cap < 1) e.maxCapacity = 'El aforo debe ser un número entero mayor que 0.';
    else if (cap > 100_000) e.maxCapacity = 'El aforo máximo permitido es 100.000 personas.';
    if (!d.multiDay) {
      if (!d.startAt) e.startAt = 'Elige cuándo empieza el evento.';
      else if (ms(d.startAt) < now) e.startAt = 'La fecha de inicio ya pasó. Elige una fecha futura.';
      if (!d.endAt) e.endAt = 'Elige cuándo termina el evento.';
      else if (d.startAt && ms(d.endAt) <= ms(d.startAt)) e.endAt = 'El fin debe ser posterior al inicio.';
      else if (d.startAt && ms(d.endAt) - ms(d.startAt) > 2 * DAY) e.endAt = 'Una jornada no puede durar más de 48 horas. Si son varios días, activa «Evento de varios días».';
    } else {
      if (d.days.length < 2) e.days = 'Un evento de varios días necesita al menos 2 jornadas.';
      const dates = new Set<string>();
      d.days.forEach((day, i) => {
        if (!day.date || !day.start || !day.end) e[`day${i}`] = 'Completa fecha, inicio y fin de esta jornada.';
        else if (ms(day.start) < now) e[`day${i}`] = 'Esta jornada empieza en el pasado.';
        else if (ms(day.end) <= ms(day.start)) e[`day${i}`] = 'La jornada debe terminar después de empezar.';
        else if (ms(day.end) - ms(day.start) > 2 * DAY) e[`day${i}`] = 'Una jornada no puede durar más de 48 horas.';
        else if (day.capacity && (Number(day.capacity) < 1 || Number(day.capacity) > cap)) e[`day${i}`] = `El aforo del día debe estar entre 1 y el aforo general (${cap || '—'}).`;
        if (day.date && dates.has(day.date)) e[`day${i}`] = 'Ya hay otra jornada en esta fecha.';
        dates.add(day.date);
      });
    }
    for (const [key, file] of Object.entries(files)) {
      if (!file) continue;
      if (!['image/jpeg', 'image/png', 'image/webp'].includes(file.type)) e[key] = 'Usa una imagen JPG, PNG o WEBP.';
      else if (file.size > 5 * 1024 * 1024) e[key] = 'La imagen pesa más de 5 MB.';
    }
  }
  if (step === 1) {
    const names = new Set<string>();
    d.ticketTypes.forEach((t, i) => {
      const price = Number(t.price), quota = Number(t.quota);
      if (!t.name.trim()) e[`t${i}name`] = 'Ponle un nombre (General, VIP, Preventa…).';
      else if (names.has(t.name.trim().toLowerCase())) e[`t${i}name`] = 'Ya hay otra entrada con este nombre.';
      names.add(t.name.trim().toLowerCase());
      if (t.price === '' || !Number.isFinite(price) || price < 0) e[`t${i}price`] = 'Precio en Bs (0 si es gratuita).';
      else if (!/^\d+(\.\d{1,2})?$/.test(t.price)) e[`t${i}price`] = 'Máximo 2 decimales.';
      if (!Number.isInteger(quota) || quota < 1) e[`t${i}quota`] = 'Cupo entero mayor que 0.';
      if (d.multiDay && t.days.length === 0 && d.days.length === 0) e[`t${i}days`] = 'Elige qué días cubre.';
    });
    const dayCount = d.multiDay ? d.days.length : 1;
    for (let k = 0; k < dayCount; k++) {
      const dayCap = Number((d.multiDay && d.days[k]?.capacity) || cap);
      const sum = d.ticketTypes.filter(t => !d.multiDay || !t.days.length || t.days.includes(k)).reduce((n, t) => n + (Number(t.quota) || 0), 0);
      if (sum > dayCap) e.quota = `Los cupos que cubren ${d.multiDay ? d.days[k].name || `el día ${k + 1}` : 'el evento'} suman ${sum} y superan el aforo de ${dayCap}. Baja algún cupo o sube el aforo.`;
    }
  }
  if (step === 2) {
    const { end } = windowOf(d);
    if (d.accessMode === 'PHYSICAL_WRISTBAND') {
      if (!d.wristbandCutoffAt) e.wristbandCutoffAt = 'Indica hasta cuándo las compras reciben manilla física.';
      else if (ms(d.wristbandCutoffAt) < now) e.wristbandCutoffAt = 'Esta fecha ya pasó.';
      else if (end && ms(d.wristbandCutoffAt) > ms(end)) e.wristbandCutoffAt = 'Debe ser antes de que termine el evento.';
    }
    if (d.pointsExpireAt && end && ms(d.pointsExpireAt) < ms(end)) e.pointsExpireAt = 'El vencimiento no puede ser antes de que termine el evento.';
    else if (d.pointsExpireAt && end && ms(d.pointsExpireAt) - ms(end) > 366 * DAY) e.pointsExpireAt = 'Máximo un año después del evento.';
  }
  return e;
}

function Err({ children }: { children?: string }) { return children ? <small className="field-error" role="alert"><AlertTriangle size={13} aria-hidden />{children}</small> : null; }
function Hint({ children }: { children: ReactNode }) { return <small className="field-hint">{children}</small>; }
function Guide({ title, children }: { title: string; children: ReactNode }) { return <div className="wz-guide-item"><b>{title}</b><p>{children}</p></div>; }

function ImageDrop({ label, hint, file, onFile, error, wide }: { label: string; hint: string; file?: File; onFile: (f?: File) => void; error?: string; wide?: boolean }) {
  const [url, setUrl] = useState<string>();
  useEffect(() => { if (!file) { setUrl(undefined); return; } const next = URL.createObjectURL(file); setUrl(next); return () => URL.revokeObjectURL(next); }, [file]);
  return <div className={`s2-field wz-drop${wide ? ' is-wide' : ''}`}>
    <span>{label} <em className="opt">(opcional)</em></span>
    <label className={`wz-drop-box${url ? ' has-image' : ''}`} onDragOver={e => e.preventDefault()} onDrop={e => { e.preventDefault(); onFile(e.dataTransfer.files?.[0]); }}>
      {url ? <img src={url} alt={`Vista previa: ${label}`} /> : <span className="wz-drop-empty"><ImagePlus size={26} aria-hidden /><b>Arrastra o elige una imagen</b><small>{hint}</small></span>}
      <input type="file" accept="image/jpeg,image/png,image/webp" onChange={e => onFile(e.target.files?.[0])} />
    </label>
    {file && <button type="button" className="s2-text" onClick={() => onFile(undefined)}>Quitar imagen</button>}
    <Err>{error}</Err>
  </div>;
}

/**
 * Selector de representante: muestra primero a quienes ya pertenecen al organizador elegido o ya fueron organizadores;
 * el resto se encuentra escribiendo nombre, correo o CI (nunca se lista toda la base de usuarios).
 */
function OrganizerPicker({ users, organizationId, value, onChange }: { users: Catalogs['users']; organizationId: string; value: string; onChange: (id: string) => void }) {
  const [query, setQuery] = useState('');
  const norm = (t: string) => t.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
  const q = norm(query.trim());
  const selected = users.find(u => u.id === value);
  const suggested = users.filter(u => (organizationId && u.organizationIds?.includes(organizationId)) || u.isOrganizer);
  const results = q.length >= 2 ? users.filter(u => norm(`${u.first_name} ${u.last_name} ${u.email} ${u.document_number ?? ''}`).includes(q)).slice(0, 8) : suggested.slice(0, 8);
  return <div className="org-picker">
    {selected ? <div className="org-selected"><span className="org-avatar">{selected.first_name[0]}{selected.last_name[0]}</span><div><b>{selected.first_name} {selected.last_name}</b><small>{selected.email}</small></div><button type="button" className="s2-text" onClick={() => onChange('')}>Quitar</button></div>
      : <p className="ds-muted" style={{ margin: 0 }}>Sin representante por ahora (puedes agregarlo después).</p>}
    <label className="s2-field"><span>Buscar persona</span><input type="search" value={query} onChange={e => setQuery(e.target.value)} placeholder="Escribe nombre, correo o CI (mínimo 2 letras)" /></label>
    <small className="field-hint">{q.length >= 2 ? `${results.length} coincidencia(s)` : suggested.length ? 'Sugeridos: personas del organizador o que ya fueron representantes.' : 'Escribe para buscar entre las cuentas registradas.'}</small>
    <div className="org-results">{results.map(u => <button type="button" key={u.id} className={u.id === value ? 'active' : ''} onClick={() => onChange(u.id)}><span className="org-avatar">{u.first_name[0]}{u.last_name[0]}</span><span><b>{u.first_name} {u.last_name}</b><small>{u.email}{u.document_number ? ` · CI ${u.document_number}` : ''}</small></span>{(organizationId && u.organizationIds?.includes(organizationId)) ? <em>Del organizador</em> : u.isOrganizer ? <em>Representante</em> : null}</button>)}{q.length >= 2 && !results.length && <p className="ds-muted">Nadie coincide. La persona debe tener una cuenta registrada en QPass.</p>}</div>
  </div>;
}

export default function EventWizard() {
  const { data: session } = useCurrentUser();
  const nav = useNavigate();
  const q = useQueryClient();
  const [step, setStep] = useState(0);
  const [d, setD] = useState<Draft>(empty);
  const [logo, setLogo] = useState<File>();
  const [banner, setBanner] = useState<File>();
  const [shown, setShown] = useState<Errors>({});
  const [bannerUrl, setBannerUrl] = useState<string>();
  useEffect(() => { if (!banner) { setBannerUrl(undefined); return; } const u = URL.createObjectURL(banner); setBannerUrl(u); return () => URL.revokeObjectURL(u); }, [banner]);
  const [logoUrl, setLogoUrl] = useState<string>();
  useEffect(() => { if (!logo) { setLogoUrl(undefined); return; } const u = URL.createObjectURL(logo); setLogoUrl(u); return () => URL.revokeObjectURL(u); }, [logo]);
  const catalogs = useQuery({ queryKey: ['management', 'catalogs'], queryFn: () => api<Catalogs>('/management/catalogs') });
  const set = <K extends keyof Draft>(key: K, value: Draft[K]) => setD(v => ({ ...v, [key]: value }));
  const errors = useMemo(() => validate(step, d, { logo, banner }), [step, d, logo, banner]);
  const err = (key: string) => shown[key] && errors[key] ? errors[key] : undefined;
  const win = windowOf(d);
  const now = nowLocal();
  const create = useMutation({
    mutationFn: async () => {
      const logoAssetId = logo ? (await upload(logo)).id : undefined;
      const bannerAssetId = banner ? (await upload(banner)).id : undefined;
      return api<{ id: string }>('/management/events', { method: 'POST', body: JSON.stringify({
        name: d.name.trim(), description: d.description.trim(), organizationId: d.organizationId || undefined, newOrganization: d.newOrganizationName.trim() ? { name: d.newOrganizationName.trim() } : undefined,
        startAt: zonedIso(win.start), endAt: zonedIso(win.end),
        days: d.multiDay ? d.days.map(day => ({ date: day.date, name: day.name.trim() || undefined, startAt: zonedIso(day.start), endAt: zonedIso(day.end), capacity: day.capacity ? Number(day.capacity) : undefined })) : undefined,
        pointsExpireAt: zonedIso(d.pointsExpireAt), location: d.location.trim(), venueName: d.venueName.trim() || undefined, address: d.address.trim() || undefined,
        latitude: d.latitude ? Number(d.latitude) : undefined, longitude: d.longitude ? Number(d.longitude) : undefined,
        maxCapacity: Number(d.maxCapacity), accessMode: d.accessMode, wristbandCutoffAt: d.accessMode === 'PHYSICAL_WRISTBAND' ? zonedIso(d.wristbandCutoffAt) : undefined,
        primaryColor: d.primaryColor, accentColor: d.accentColor, logoAssetId, bannerAssetId,
        ticketTypes: d.ticketTypes.map(t => ({ name: t.name.trim(), description: t.description.trim(), price: Number(t.price), quota: Number(t.quota), isActive: true, dayIndexes: d.multiDay ? (t.days.length ? t.days : d.days.map((_, i) => i)) : undefined })),
        businessIds: d.businessIds, organizerUserIds: d.organizerUserId ? [d.organizerUserId] : [],
      }) });
    },
    onSuccess: (event) => {
      void q.invalidateQueries({ queryKey: ['management'] });
      void q.invalidateQueries({ queryKey: ['public', 'events'] });
      toast.success('¡Evento creado! Ahora asigna su personal y carga el QR bancario en Configuración.');
      nav(`/admin/events/${event.id}`);
    },
    onError: (e) => toast.error(e instanceof ApiError ? e.message : 'No se pudo crear el evento.'),
  });
  if (session && session.user.globalRole !== 'ADMIN') return <Navigate to={session.homeRoute} />;

  function next() {
    const current = validate(step, d, { logo, banner });
    setShown(Object.fromEntries(Object.keys(current).map(k => [k, current[k]])));
    if (Object.keys(current).length) { toast.error(Object.values(current)[0]); return; }
    setShown({}); setStep(s => s + 1); window.scrollTo({ top: 0, behavior: 'smooth' });
  }
  const touch = (key: string) => setShown(s => ({ ...s, [key]: 'x' }));
  const quotaSum = d.ticketTypes.reduce((n, t) => n + (Number(t.quota) || 0), 0);
  const cap = Number(d.maxCapacity) || 0;
  const defaultCutoff = win.start ? plusLocal(win.start, -3 * DAY).slice(0, 10) + 'T23:59' : '';
  const defaultExpiry = win.end ? plusLocal(win.end, 30 * DAY) : '';
  const preview: PublicEvent = {
    id: 'preview', name: d.name || 'Nombre de tu evento', start_at: win.start ? new Date(ms(win.start)).toISOString() : new Date(Date.now() + 7 * DAY).toISOString(), end_at: win.end ? new Date(ms(win.end)).toISOString() : new Date(Date.now() + 7 * DAY + 6 * HOUR).toISOString(),
    location: d.location || 'Ciudad', venue_name: d.venueName || 'Recinto', primary_color: d.primaryColor, accent_color: d.accentColor, max_capacity: cap, access_mode: d.accessMode, status: 'PROGRAMADO',
    organizations: { id: '0', name: d.newOrganizationName || catalogs.data?.organizations.find(o => o.id === d.organizationId)?.name || 'Organizador' },
    event_days: d.multiDay ? d.days.map((day, i) => ({ id: String(i), day_date: day.date, start_at: day.start, end_at: day.end })) : undefined,
    price_from: d.ticketTypes.some(t => t.price !== '') ? String(Math.min(...d.ticketTypes.filter(t => t.price !== '').map(t => Number(t.price)))) : null,
    media_assets_events_banner_asset_idTomedia_assets: bannerUrl ? { url: bannerUrl, mime_type: 'image/jpeg' } : undefined,
    media_assets_events_logo_asset_idTomedia_assets: logoUrl ? { url: logoUrl, mime_type: 'image/png' } : undefined,
  };

  return <AppShell><div className="s2-page wz">
    <Link className="s2-back" to="/admin/events"><ArrowLeft size={17} /> Mis eventos</Link>
    <header className="s2-heading"><div><span>NUEVO EVENTO · PASO {step + 1} DE {STEPS.length}</span><h1>Crear evento</h1><p>Completa los pasos en orden. Nada se guarda hasta que confirmes al final; puedes volver atrás cuando quieras. El evento empieza en estado <b>Programado</b> y pasa solo a <b>En curso</b> y <b>Finalizado</b> según sus fechas.</p></div></header>
    <ol className="wz-steps" aria-label="Pasos">{STEPS.map((s, i) => { const I = s.icon; return <li key={s.title} className={i === step ? 'is-current' : i < step ? 'is-done' : ''}><button type="button" disabled={i > step} onClick={() => i < step && setStep(i)} aria-current={i === step ? 'step' : undefined}><span>{i < step ? <CheckCircle2 size={16} /> : <I size={16} />}</span><b>{s.title}</b><small>{s.hint}</small></button></li>; })}<i className="wz-steps-bar" style={{ width: `${(step / (STEPS.length - 1)) * 100}%` }} /></ol>

    <div className="wz-layout">
      <div className="wz-main">
        {step === 0 && <>
          <section className="s2-panel wz-card"><h2><Sparkles size={18} aria-hidden />Datos básicos</h2>
            <div className="s2-form-grid">
              <label className="s2-field s2-wide"><span className="field-required">Nombre del evento</span><input value={d.name} maxLength={120} onBlur={() => touch('name')} onChange={e => set('name', e.target.value)} placeholder="Ej. Festival de Verano Cochabamba 2027" aria-invalid={!!err('name')} /><Hint>Es el título público que verán los asistentes en la agenda y en sus entradas.</Hint><Err>{err('name')}</Err></label>
              <label className="s2-field s2-wide"><span>Descripción</span><textarea value={d.description} maxLength={2000} rows={4} onBlur={() => touch('description')} onChange={e => set('description', e.target.value)} placeholder="¿Qué vivirán los asistentes? Artistas, ambiente, horarios importantes…" /><Hint>{d.description.length}/2000 · Aparece en la página del evento. Una buena descripción vende más entradas.</Hint><Err>{err('description')}</Err></label>
              <label className="s2-field"><span className="field-required">Organizador</span><select value={d.organizationId} onBlur={() => touch('organization')} onChange={e => setD(v => ({ ...v, organizationId: e.target.value, newOrganizationName: e.target.value ? '' : v.newOrganizationName }))}><option value="">Elegir organizador…</option>{catalogs.data?.organizations.map(o => <option key={o.id} value={o.id}>{o.name}</option>)}</select><Hint>La empresa o institución responsable del evento.</Hint><Err>{err('organization')}</Err></label>
              <label className="s2-field"><span>…o registra uno nuevo</span><input value={d.newOrganizationName} disabled={!!d.organizationId} onChange={e => set('newOrganizationName', e.target.value)} placeholder="Nombre de la organización" /><Hint>Solo si no está en la lista.</Hint></label>
            </div>
          </section>

          <section className="s2-panel wz-card"><h2><MapPin size={18} aria-hidden />Lugar</h2>
            <div className="s2-form-grid">
              <label className="s2-field"><span className="field-required">Ciudad</span><input value={d.location} onBlur={() => touch('location')} onChange={e => set('location', e.target.value)} placeholder="Cochabamba" list="wz-cities" /><datalist id="wz-cities">{['Cochabamba', 'La Paz', 'Santa Cruz de la Sierra', 'Sucre', 'Tarija', 'Oruro', 'Potosí', 'El Alto', 'Trinidad', 'Cobija'].map(c => <option key={c} value={c} />)}</datalist><Err>{err('location')}</Err></label>
              <label className="s2-field"><span className="field-required">Recinto</span><input value={d.venueName} onBlur={() => touch('venueName')} onChange={e => set('venueName', e.target.value)} placeholder="Complejo Ferial Cochabamba" /><Err>{err('venueName')}</Err></label>
              <label className="s2-field s2-wide"><span>Dirección</span><input value={d.address} onChange={e => set('address', e.target.value)} placeholder="Av. Ramón Rivero s/n, zona Las Cuadras" /><Hint>Referencia escrita para quien no use el mapa.</Hint></label>
              <MapLinkField latitude={d.latitude} longitude={d.longitude} onChange={(latitude, longitude) => setD(v => ({ ...v, latitude, longitude }))} onPlaceName={name => setD(v => v.venueName ? v : { ...v, venueName: name })} />
            </div>
          </section>

          <section className="s2-panel wz-card"><h2><CalendarDays size={18} aria-hidden />Fechas y aforo</h2>
            <label className="wz-switch"><input type="checkbox" checked={d.multiDay} onChange={e => setD(v => ({ ...v, multiDay: e.target.checked, days: e.target.checked && !v.days.length ? [blankDay(v.startAt.slice(0, 10)), blankDay(v.startAt ? plusLocal(v.startAt, DAY).slice(0, 10) : '')] : v.days }))} /><span><b>Evento de varios días</b><small>Un mismo evento con varias jornadas (ej. festival de 3 días): mismas marcas, negocios y personal. Puedes vender entradas por día o pases completos.</small></span></label>
            {!d.multiDay ? <div className="s2-form-grid">
              <label className="s2-field"><span className="field-required">Inicio</span><input type="datetime-local" min={now} value={d.startAt} onBlur={() => touch('startAt')} onChange={e => setD(v => ({ ...v, startAt: e.target.value, endAt: v.endAt && ms(v.endAt) > ms(e.target.value) ? v.endAt : e.target.value ? plusLocal(e.target.value, 6 * HOUR) : '' }))} /><Hint>Hora de Bolivia, formato 24 h. Desde esta hora la puerta registra ingresos.</Hint><Err>{err('startAt')}</Err></label>
              <label className="s2-field"><span className="field-required">Fin</span><input type="datetime-local" min={d.startAt || now} value={d.endAt} onBlur={() => touch('endAt')} onChange={e => set('endAt', e.target.value)} /><Hint>{d.startAt && d.endAt && ms(d.endAt) > ms(d.startAt) ? `Dura ${Math.round((ms(d.endAt) - ms(d.startAt)) / HOUR * 10) / 10} horas. Si termina pasada la medianoche, elige la fecha del día siguiente.` : 'Se completa sola con 6 horas después del inicio; ajústala si hace falta.'}</Hint><Err>{err('endAt')}</Err></label>
            </div> : <div className="wz-days">
              {d.days.map((day, i) => <div className={`wz-day${err(`day${i}`) || (shown[`day${i}`] && errors[`day${i}`]) ? ' has-error' : ''}`} key={i}>
                <b className="wz-day-n">Día {i + 1}</b>
                <label className="s2-field"><span>Fecha</span><input type="date" min={now.slice(0, 10)} value={day.date} onChange={e => setD(v => ({ ...v, days: v.days.map((y, j) => j === i ? { ...y, date: e.target.value, start: e.target.value ? `${e.target.value}T${(y.start || 'T18:00').slice(-5)}` : '', end: e.target.value ? `${e.target.value}T${(y.end || 'T23:59').slice(-5)}` : '' } : y) }))} /></label>
                <label className="s2-field"><span>Nombre <em className="opt">(opcional)</em></span><input value={day.name} placeholder={`Ej. Día ${i + 1} · Apertura`} onChange={e => setD(v => ({ ...v, days: v.days.map((y, j) => j === i ? { ...y, name: e.target.value } : y) }))} /></label>
                <label className="s2-field"><span>Inicio</span><input type="datetime-local" min={now} value={day.start} onChange={e => setD(v => ({ ...v, days: v.days.map((y, j) => j === i ? { ...y, start: e.target.value } : y) }))} /></label>
                <label className="s2-field"><span>Fin</span><input type="datetime-local" min={day.start || now} value={day.end} onChange={e => setD(v => ({ ...v, days: v.days.map((y, j) => j === i ? { ...y, end: e.target.value } : y) }))} /></label>
                <label className="s2-field"><span>Aforo del día <em className="opt">(opcional)</em></span><input type="number" min={1} value={day.capacity} placeholder={d.maxCapacity || 'General'} onChange={e => setD(v => ({ ...v, days: v.days.map((y, j) => j === i ? { ...y, capacity: e.target.value } : y) }))} /></label>
                <button type="button" className="wz-icon" aria-label={`Quitar día ${i + 1}`} disabled={d.days.length <= 2} onClick={() => setD(v => ({ ...v, days: v.days.filter((_, j) => j !== i), ticketTypes: v.ticketTypes.map(t => ({ ...t, days: t.days.filter(k => k !== i).map(k => (k > i ? k - 1 : k)) })) }))}><Trash2 size={17} /></button>
                {shown[`day${i}`] !== undefined || Object.keys(shown).length ? <div className="wz-day-error"><Err>{errors[`day${i}`]}</Err></div> : null}
              </div>)}
              <button type="button" className="s2-outline" onClick={() => setD(v => ({ ...v, days: [...v.days, blankDay(v.days.at(-1)?.date ? plusLocal(`${v.days.at(-1)!.date}T12:00`, DAY).slice(0, 10) : '')] }))}><Plus size={16} />Agregar jornada</button>
              <Hint>Cada jornada tiene su propio horario y aforo. El inicio y fin del evento se calculan solos con la primera y la última jornada.</Hint>
              <Err>{err('days')}</Err>
            </div>}
            <div className="s2-form-grid" style={{ marginTop: 16 }}>
              <label className="s2-field"><span className="field-required">Aforo máximo</span><input type="number" min={1} max={100000} inputMode="numeric" value={d.maxCapacity} onBlur={() => touch('maxCapacity')} onChange={e => set('maxCapacity', e.target.value.replace(/\D/g, ''))} placeholder="Ej. 1200" /><Hint>Cuántas personas pueden estar en el evento. La suma de cupos de las entradas nunca lo supera.</Hint><Err>{err('maxCapacity')}</Err></label>
            </div>
          </section>

          <section className="s2-panel wz-card"><h2><ImagePlus size={18} aria-hidden />Identidad visual</h2>
            <p className="ds-muted" style={{ marginTop: 0 }}>Los colores tiñen la página del evento, las entradas y el panel del personal mientras trabaja en este evento.</p>
            <div className="wz-palettes">{PALETTES.map(([name, p, a]) => <button key={name} type="button" className={d.primaryColor === p && d.accentColor === a ? 'active' : ''} onClick={() => setD(v => ({ ...v, primaryColor: p, accentColor: a }))} title={name}><i style={{ background: `linear-gradient(120deg, ${p}, ${a})` }} /><span>{name}</span></button>)}</div>
            <div className="s2-form-grid">
              <label className="s2-field wz-color"><span>Color principal</span><div><input type="color" value={d.primaryColor} onChange={e => set('primaryColor', e.target.value)} /><code>{d.primaryColor}</code></div></label>
              <label className="s2-field wz-color"><span>Color de acento</span><div><input type="color" value={d.accentColor} onChange={e => set('accentColor', e.target.value)} /><code>{d.accentColor}</code></div></label>
              <ImageDrop label="Banner" hint="Horizontal 16:9 · JPG, PNG o WEBP · máx. 5 MB" file={banner} onFile={setBanner} error={errors.banner} wide />
              <ImageDrop label="Logo" hint="PNG con fondo transparente · máx. 5 MB" file={logo} onFile={setLogo} error={errors.logo} />
            </div>
          </section>
        </>}

        {step === 1 && <section className="s2-panel wz-card"><h2><Ticket size={18} aria-hidden />Tipos de entrada</h2>
          <p className="ds-muted" style={{ marginTop: 0 }}>Cada tipo es una entrada que se vende por separado, con su precio y su cupo. Ejemplos: General, VIP, Preventa{d.multiDay ? ', Día 1, Full Pass' : ''}. Después de crear el evento podrás editar precios, cupos y periodos de venta.</p>
          <div className="wz-presets"><small>Agregar rápido:</small>{[['General', ''], ['VIP', 'Zona preferencial y barra exclusiva.'], ['Preventa', 'Precio especial por tiempo limitado.'], ['Cortesía', 'Entrada gratuita para invitados.']].map(([n, desc]) => <button key={n} type="button" className="chip" disabled={d.ticketTypes.some(t => t.name.toLowerCase() === n.toLowerCase())} onClick={() => set('ticketTypes', [...d.ticketTypes, { name: n, description: desc, price: n === 'Cortesía' ? '0' : '', quota: '', days: [] }])}><Plus size={13} />{n}</button>)}</div>
          <div className="wz-tickets">{d.ticketTypes.map((t, i) => <div className="wz-ticket" key={i}>
            <div className="wz-ticket-head"><b>Entrada {i + 1}</b><button type="button" className="wz-icon" aria-label="Quitar entrada" disabled={d.ticketTypes.length === 1} onClick={() => set('ticketTypes', d.ticketTypes.filter((_, j) => j !== i))}><Trash2 size={16} /></button></div>
            <div className="wz-ticket-grid">
              <label className="s2-field"><span className="field-required">Nombre</span><input value={t.name} onBlur={() => touch(`t${i}name`)} onChange={e => set('ticketTypes', d.ticketTypes.map((x, j) => j === i ? { ...x, name: e.target.value } : x))} /><Err>{err(`t${i}name`)}</Err></label>
              <label className="s2-field"><span className="field-required">Precio (Bs)</span><input inputMode="decimal" value={t.price} placeholder="0,00" onBlur={() => touch(`t${i}price`)} onChange={e => set('ticketTypes', d.ticketTypes.map((x, j) => j === i ? { ...x, price: e.target.value.replace(',', '.').replace(/[^\d.]/g, '') } : x))} /><Err>{err(`t${i}price`)}</Err></label>
              <label className="s2-field"><span className="field-required">Cupo</span><input inputMode="numeric" value={t.quota} placeholder="Ej. 500" onBlur={() => touch(`t${i}quota`)} onChange={e => set('ticketTypes', d.ticketTypes.map((x, j) => j === i ? { ...x, quota: e.target.value.replace(/\D/g, '') } : x))} /><Err>{err(`t${i}quota`)}</Err></label>
              <label className="s2-field wz-span"><span>Descripción <em className="opt">(opcional)</em></span><input value={t.description} placeholder="Qué incluye esta entrada" onChange={e => set('ticketTypes', d.ticketTypes.map((x, j) => j === i ? { ...x, description: e.target.value } : x))} /></label>
            </div>
            {d.multiDay && <div className="wz-coverage"><small>¿Qué jornadas incluye?</small><label className="chip-check"><input type="checkbox" checked={!t.days.length} onChange={e => set('ticketTypes', d.ticketTypes.map((x, j) => j === i ? { ...x, days: e.target.checked ? [] : [0] } : x))} />Pase completo</label>{d.days.map((day, k) => <label className="chip-check" key={k}><input type="checkbox" checked={!t.days.length || t.days.includes(k)} onChange={e => set('ticketTypes', d.ticketTypes.map((x, j) => { if (j !== i) return x; const base = x.days.length ? x.days : d.days.map((_, n) => n); const nextDays = e.target.checked ? [...new Set([...base, k])].sort() : base.filter(n => n !== k); return { ...x, days: nextDays.length === d.days.length ? [] : nextDays.length ? nextDays : base }; }))} />{day.name || `Día ${k + 1}`}</label>)}</div>}
          </div>)}</div>
          <button type="button" className="s2-outline" onClick={() => set('ticketTypes', [...d.ticketTypes, { name: '', description: '', price: '', quota: '', days: [] }])}><Plus size={16} />Agregar otro tipo</button>
          <div className={`wz-meter${quotaSum > cap ? ' is-over' : ''}`}><div><b>{quotaSum.toLocaleString('es-BO')}</b> de <b>{cap.toLocaleString('es-BO')}</b> lugares asignados a entradas{d.multiDay ? ' (suma de todos los tipos)' : ''}</div><span><i style={{ width: `${Math.min(100, cap ? (quotaSum / cap) * 100 : 0)}%` }} /></span></div>
          <Err>{shown.quota !== undefined || Object.keys(shown).length ? errors.quota : undefined}</Err>
        </section>}

        {step === 2 && <>
          <section className="s2-panel wz-card"><h2><QrCode size={18} aria-hidden />¿Cómo entran los asistentes?</h2>
            <div className="wz-modes">
              <button type="button" className={d.accessMode === 'VIRTUAL_QR' ? 'active' : ''} onClick={() => set('accessMode', 'VIRTUAL_QR')}><QrCode size={26} /><b>QR en el teléfono</b><span>Cada entrada aprobada muestra un QR en «Mis entradas». Ideal para eventos de una noche. No requiere imprimir nada.</span></button>
              <button type="button" className={d.accessMode === 'PHYSICAL_WRISTBAND' ? 'active' : ''} onClick={() => setD(v => ({ ...v, accessMode: 'PHYSICAL_WRISTBAND', wristbandCutoffAt: v.wristbandCutoffAt || defaultCutoff }))}><Ticket size={26} /><b>Manilla física con QR</b><span>Se imprimen QR en manillas y el supervisor las entrega al verificar el CI. Ideal para festivales de varios días.</span></button>
            </div>
            {d.accessMode === 'PHYSICAL_WRISTBAND' && <div className="s2-form-grid" style={{ marginTop: 16 }}>
              <label className="s2-field"><span className="field-required">Límite para recibir manilla</span><input type="datetime-local" min={now} max={win.end || undefined} value={d.wristbandCutoffAt} onBlur={() => touch('wristbandCutoffAt')} onChange={e => set('wristbandCutoffAt', e.target.value)} /><Hint>Las compras aprobadas <b>hasta</b> esta fecha reciben manilla física; las posteriores reciben QR en el teléfono (ya no hay tiempo de imprimir). Sugerido: 3 días antes del inicio, para imprimir con tiempo; en festivales de varios días puede extenderse hasta una jornada intermedia.</Hint><Err>{err('wristbandCutoffAt')}</Err></label>
            </div>}
          </section>
          <section className="s2-panel wz-card"><h2><WalletCards size={18} aria-hidden />Billetera del evento</h2>
            <p className="ds-muted" style={{ marginTop: 0 }}>Dentro del evento no se usa efectivo: los asistentes recargan puntos (1 punto = Bs 1) y pagan en las tiendas. Los puntos de este evento <b>solo</b> sirven en este evento y vencen en una fecha.</p>
            <div className="s2-form-grid">
              <label className="s2-field"><span>Vencimiento de los puntos <em className="opt">(opcional)</em></span><input type="datetime-local" min={win.end || now} value={d.pointsExpireAt} onBlur={() => touch('pointsExpireAt')} onChange={e => set('pointsExpireAt', e.target.value)} /><Hint>Si lo dejas vacío vencen 30 días después del fin{defaultExpiry ? `: ${fmt(defaultExpiry, { day: 'numeric', month: 'long', year: 'numeric', hour: '2-digit', minute: '2-digit' })}` : ''}. Hasta entonces el asistente puede pedir la devolución de su saldo en efectivo.</Hint><Err>{err('pointsExpireAt')}</Err></label>
            </div>
          </section>
        </>}

        {step === 3 && <section className="s2-panel wz-card"><h2><Store size={18} aria-hidden />Negocios que venderán dentro</h2>
          <p className="ds-muted" style={{ marginTop: 0 }}>Marca los bares, comidas o tiendas que participarán. Cada negocio administrará después sus tiendas, productos, stock y ayudantes desde su propio panel, y cobrará con puntos. Puedes agregar o quitar negocios después.</p>
          {!catalogs.data?.businesses.length ? <p className="ds-muted">No hay negocios registrados. Regístralos en <Link className="s2-text" to="/admin/businesses">Negocios asociados</Link>.</p> : <div className="wz-biz">{catalogs.data.businesses.map(b => <label key={b.id} className={d.businessIds.includes(b.id) ? 'active' : ''}><input type="checkbox" checked={d.businessIds.includes(b.id)} onChange={e => set('businessIds', e.target.checked ? [...d.businessIds, b.id] : d.businessIds.filter(x => x !== b.id))} /><span className="wz-biz-avatar">{b.name.slice(0, 2).toUpperCase()}</span><div><b>{b.name}</b><small>{b.stores.length ? b.stores.map(s => s.name).join(' · ') : 'Sin tiendas todavía'}</small></div><CheckCircle2 className="wz-biz-check" size={20} /></label>)}</div>}
          <p className="ds-muted">Ninguno seleccionado también es válido (evento sin ventas internas).</p>
        </section>}

        {step === 4 && <section className="s2-panel wz-card"><h2><Users size={18} aria-hidden />Representante del organizador</h2>
          <p className="ds-muted" style={{ marginTop: 0 }}>Opcional. Es una persona del organizador que podrá <b>consultar</b> el evento (ventas de entradas, aforo) sin poder modificarlo. El personal operativo (puerta, manillas, recargas, devoluciones) se asigna después, en la pestaña <b>Personal</b> del evento.</p>
          <OrganizerPicker users={catalogs.data?.users ?? []} organizationId={d.organizationId} value={d.organizerUserId} onChange={id => set('organizerUserId', id)} />
        </section>}

        {step === 5 && <section className="s2-panel wz-card wz-review"><h2><CheckCircle2 size={18} aria-hidden />Revisa antes de crear</h2>
          <dl>
            <div><dt>Evento</dt><dd>{d.name}<small>{d.newOrganizationName || catalogs.data?.organizations.find(o => o.id === d.organizationId)?.name}</small></dd></div>
            <div><dt>Lugar</dt><dd>{d.venueName}, {d.location}<small>{d.address || 'Sin dirección'} · {d.latitude ? 'Con mapa' : 'Sin mapa'}</small></dd></div>
            <div><dt>Fechas</dt><dd>{fmt(win.start)} → {fmt(win.end)}<small>{d.multiDay ? `${d.days.length} jornadas: ${d.days.map(x => x.name || x.date).join(' · ')}` : 'Jornada única'}</small></dd></div>
            <div><dt>Aforo</dt><dd>{cap.toLocaleString('es-BO')} personas</dd></div>
            <div><dt>Entradas</dt><dd>{d.ticketTypes.map(t => `${t.name} ${money(t.price)} (cupo ${t.quota})`).join(' · ')}</dd></div>
            <div><dt>Acceso</dt><dd>{d.accessMode === 'VIRTUAL_QR' ? 'QR en el teléfono' : `Manilla física hasta ${fmt(d.wristbandCutoffAt)}`}</dd></div>
            <div><dt>Puntos vencen</dt><dd>{d.pointsExpireAt ? fmt(d.pointsExpireAt) : `${fmt(defaultExpiry)} (fin + 30 días)`}</dd></div>
            <div><dt>Negocios</dt><dd>{d.businessIds.length ? catalogs.data?.businesses.filter(b => d.businessIds.includes(b.id)).map(b => b.name).join(', ') : 'Ninguno'}</dd></div>
          </dl>
          <div className="wz-next"><Lightbulb size={18} aria-hidden /><div><b>Después de crearlo</b><ol><li>En <b>Configuración</b> sube el QR bancario oficial: sin él no se pueden vender entradas.</li><li>En <b>Personal</b> asigna supervisores, recargadores y devoluciones.</li>{d.accessMode === 'PHYSICAL_WRISTBAND' && <li>En <b>QRs y Manillas</b> genera el lote de QR para imprimir.</li>}<li>Comparte la página pública del evento.</li></ol></div></div>
        </section>}

        <div className="s2-actions wz-actions">
          <button type="button" className="s2-outline" onClick={() => (step ? setStep(step - 1) : nav('/admin/events'))}><ArrowLeft size={16} />{step ? 'Anterior' : 'Cancelar'}</button>
          {Object.keys(errors).length > 0 && step < 5 && <span className="wz-pending"><XCircle size={15} />{Object.keys(errors).length} {Object.keys(errors).length === 1 ? 'dato por completar' : 'datos por completar'}</span>}
          {step < 5 ? <button type="button" className="button" onClick={next}>Continuar <ArrowRight size={17} /></button> : <button type="button" className="button" disabled={create.isPending} onClick={() => create.mutate()}>{create.isPending ? 'Creando evento…' : 'Confirmar y crear evento'} <CheckCircle2 size={17} /></button>}
        </div>
      </div>

      <aside className="wz-side">
        <div className="wz-preview"><small>VISTA PREVIA PÚBLICA</small><div className="wz-preview-card" aria-hidden><EventCard event={preview} /></div></div>
        <div className="wz-guide"><b className="wz-guide-title"><Lightbulb size={16} aria-hidden />Guía de este paso</b>
          {step === 0 && <><Guide title="Fechas en hora de Bolivia">Todo se escribe en hora de Bolivia y formato 24 h. No se pueden elegir fechas pasadas.</Guide><Guide title="¿Una noche o varios días?">Si el evento cruza la medianoche (ej. 22:00 a 04:00) sigue siendo de un día. Usa «varios días» solo cuando hay jornadas separadas.</Guide><Guide title="Ubicación">Con el enlace de Google Maps, la página del evento muestra el mapa y el botón «Cómo llegar».</Guide></>}
          {step === 1 && <><Guide title="Cupos">La suma de cupos no puede superar el aforo. Así nunca se venden más entradas que lugares.</Guide><Guide title="Precios">En bolivianos. Usa 0 para cortesías o invitados.</Guide><Guide title="Entrada por persona">Cada entrada lleva el nombre de su titular y se verifica con su foto en la puerta.</Guide></>}
          {step === 2 && <><Guide title="QR o manilla">Puedes cambiar la modalidad después, mientras no haya entradas físicas emitidas.</Guide><Guide title="Billetera">Los puntos se recargan en efectivo y no pasan de un evento a otro.</Guide></>}
          {step === 3 && <Guide title="Negocios">Las ventas de cada negocio se liquidan al final del evento con comprobante PDF.</Guide>}
          {step === 4 && <Guide title="Organizador">Solo consulta. Nunca opera la puerta, la caja ni las ventas.</Guide>}
          {step === 5 && <Guide title="Estado">El evento se crea como Programado y aparece en la agenda pública.</Guide>}
        </div>
      </aside>
    </div>
  </div></AppShell>;
}
