import { FormEvent, useState, type ReactNode } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { ArrowLeft, CheckCircle2, Eye, EyeOff, ShieldCheck, Ticket } from 'lucide-react';
import { toast } from 'sonner';
import { useClaimInvitation, useForgotPassword, useLogin, useRegister, useResetPassword } from '../api/queries';
import { ApiError } from '../api/client';
import type { Session } from '../api/types';
import { roleLabel, useInvitationPreview } from '../api/ops';
import { Button, Callout, Field } from '../components/ui';
import FacePhotoField, { type FaceCheck } from '../components/FacePhotoField';
import { Logo } from '../components/PublicNav';
import Showpiece3D from '../components/Showpiece3D';
import { documentError } from '../api/format';

/** Destino tras ingresar. Un `return` a módulos de asistente lo resuelve `AttendeeRoute` para cuentas operativas; uno externo nunca se respeta. */
function afterAuth(s: Session, params: URLSearchParams) {
  if (s.requiresEventSelection) return '/select-event';
  if (params.get('invite')) return s.capabilities.attendeeModules ? '/my-tickets' : s.homeRoute;
  const back = params.get('return');
  return back?.startsWith('/') && !back.startsWith('//') ? back : s.homeRoute;
}
const message = (e: unknown) => e instanceof ApiError ? e.message : 'Ocurrió un error inesperado.';

function Shell({ children, title, copy }: { children: ReactNode; title: string; copy: string }) {
  return <main className="auth-page"><section className="auth-scene"><div className="auth-orb" /><Showpiece3D kind="orbit" className="auth-3d" data={{ event: 'Neon Pulse', holder: 'Tu nombre', day: 'Pase completo' }} /><Logo /><div><span>GESTIÓN DE INGRESOS</span><h2>Todo tu evento.<br /><em>Una sola experiencia.</em></h2><p>Identidad, acceso y operación conectados en una plataforma segura.</p></div><small><ShieldCheck /> Seguridad de principio a fin</small></section><section className="auth-panel"><Link className="auth-back" to="/"><ArrowLeft />Volver al inicio</Link><div className="auth-card"><header><span>CUENTA QPASS</span><h1>{title}</h1><p>{copy}</p></header>{children}</div></section></main>;
}
function Password({ label, value, onChange, error, hint }: { label: string; value: string; onChange: (v: string) => void; error?: string; hint?: string }) {
  const [show, setShow] = useState(false);
  return <label className="field"><span className="field-required">{label}</span><div className="password"><input required minLength={8} type={show ? 'text' : 'password'} value={value} onChange={e => onChange(e.target.value)} aria-invalid={!!error || undefined} autoComplete="new-password" /><button type="button" onClick={() => setShow(!show)} aria-label={show ? 'Ocultar contraseña' : 'Mostrar contraseña'}>{show ? <EyeOff /> : <Eye />}</button></div>{error ? <small className="field-error" role="alert">{error}</small> : hint && <small className="field-hint">{hint}</small>}</label>;
}

export function Login() {
  const [params] = useSearchParams(); const [email, setEmail] = useState(params.get('email') || ''); const [password, setPassword] = useState('');
  const login = useLogin(); const claim = useClaimInvitation(); const nav = useNavigate();
  async function submit(e: FormEvent) {
    e.preventDefault();
    try {
      const s = await login.mutateAsync({ email, password });
      if (params.get('invite')) { try { const result = await claim.mutateAsync(params.get('invite')!); toast.success(result.message); } catch (err) { toast.error(message(err)); } }
      nav(afterAuth(s, params));
    } catch (e) { toast.error(message(e)); }
  }
  return <Shell title="Bienvenido de nuevo" copy={params.get('invite') ? 'Inicia sesión para aceptar tu invitación.' : 'Ingresa para continuar a tu espacio.'}><form onSubmit={submit} className="auth-form"><Field label="Correo electrónico" type="email" required autoComplete="email" value={email} onChange={e => setEmail(e.target.value)} placeholder="tu@correo.com" /><label className="field"><span>Contraseña</span><input type="password" required autoComplete="current-password" value={password} onChange={e => setPassword(e.target.value)} /></label><Link className="forgot" to="/forgot-password">¿Olvidaste tu contraseña?</Link><Button busy={login.isPending} type="submit" block>Iniciar sesión</Button></form><p className="auth-switch">¿Aún no tienes cuenta? <Link to={params.get('invite') ? `/register?${params}` : '/register'}>Crear cuenta</Link></p></Shell>;
}

type RegisterForm = { firstName: string; lastName: string; email: string; documentNumber: string; phone: string; password: string; confirmPassword: string; terms: boolean };
export function Register() {
  const register = useRegister(); const nav = useNavigate(); const [params] = useSearchParams();
  const invite = params.get('invite') || '';
  const preview = useInvitationPreview(invite);
  const invitation = preview.data?.state === 'PENDIENTE' ? preview.data : undefined;
  const photoRequired = invitation ? invitation.photoRequired : true;
  const [photo, setPhoto] = useState<File>();
  const [faceCheck, setFaceCheck] = useState<FaceCheck>({ status: 'idle', message: '' });
  const [form, setForm] = useState<RegisterForm>({ firstName: '', lastName: '', email: params.get('email') || '', documentNumber: '', phone: '', password: '', confirmPassword: '', terms: false });
  const [errors, setErrors] = useState<Partial<Record<keyof RegisterForm | 'photo', string>>>({});
  const email = invitation?.email || form.email;
  const update = (key: keyof RegisterForm, value: string | boolean) => { setForm(v => ({ ...v, [key]: value })); setErrors(e => ({ ...e, [key]: undefined })); };
  function validate() {
    const next: typeof errors = {};
    if (!(form.firstName || invitation?.firstName)?.trim()) next.firstName = 'El nombre es obligatorio.';
    if (!(form.lastName || invitation?.lastName)?.trim()) next.lastName = 'El apellido es obligatorio.';
    if (!/^\S+@\S+\.\S+$/.test(email)) next.email = 'Ingresa un correo válido.';
    const ci = documentError(form.documentNumber); if (ci) next.documentNumber = ci;
    if (!/^\+?[0-9\s-]{7,20}$/.test(form.phone)) next.phone = 'Ingresa un teléfono válido (7 a 20 dígitos).';
    if (form.password.length < 8 || !/[A-Z]/.test(form.password) || !/[a-z]/.test(form.password) || !/\d/.test(form.password)) next.password = 'Mínimo 8 caracteres, con mayúscula, minúscula y número.';
    if (form.password !== form.confirmPassword) next.confirmPassword = 'Las contraseñas no coinciden.';
    if (!form.terms) next.terms = 'Debes aceptar los términos y condiciones.';
    if (photoRequired && !photo) next.photo = faceCheck.status === 'invalid' ? faceCheck.message : 'La fotografía de tu rostro es obligatoria.';
    setErrors(next);
    return !Object.keys(next).length;
  }
  async function submit(e: FormEvent) {
    e.preventDefault();
    if (register.isPending || !validate()) return toast.error('Revisa los campos marcados.');
    const data = new FormData();
    const values = { ...form, firstName: form.firstName || invitation?.firstName || '', lastName: form.lastName || invitation?.lastName || '', email };
    Object.entries(values).forEach(([k, v]) => data.set(k === 'terms' ? 'termsAccepted' : k, String(v)));
    if (photo) data.set('photo', photo);
    if (invite) data.set('inviteToken', invite);
    try { const s = await register.mutateAsync(data); toast.success(invitation ? 'Cuenta creada e invitación aceptada.' : 'Cuenta creada. ¡Bienvenido!'); nav(afterAuth(s, params)); }
    catch (e) { toast.error(message(e)); }
  }
  const title = invitation ? (invitation.kind === 'TICKET' ? 'Acepta tu entrada' : 'Completa tu cuenta') : 'Crea tu cuenta';
  const copy = invitation ? (invitation.kind === 'TICKET' ? `Recibiste una entrada para ${invitation.event?.name}. Completa tus datos para vincularla.` : invitation.kind === 'STAFF' ? `Te invitaron como ${roleLabel(invitation.roleKey)} en ${invitation.event?.name}.` : `${invitation.business?.name} te invitó como ayudante en ${invitation.event?.name}.`) : 'Tu identidad global para todos los eventos QPass.';
  return <Shell title={title} copy={copy}>
    {invite && preview.isError && <Callout tone="danger" title="Invitación no válida">{message(preview.error)} Puedes crear una cuenta normal.</Callout>}
    {preview.data && preview.data.state !== 'PENDIENTE' && <Callout tone="warning" title="Esta invitación ya no está disponible">{preview.data.state === 'ACEPTADA' ? 'Ya fue aceptada. Inicia sesión.' : 'Venció o fue revocada. Pide que te la reenvíen.'}</Callout>}
    {invitation?.kind === 'TICKET' && <Callout tone="success" title={invitation.ticketType ? `Entrada ${invitation.ticketType}` : 'Entrada asignada'}><Ticket size={14} aria-hidden style={{ verticalAlign: '-2px' }} /> {invitation.invitedBy ? `Compra de ${invitation.invitedBy}. ` : ''}{invitation.orderApproved ? 'El pago ya está aprobado.' : 'Será válida cuando se apruebe el pago.'}</Callout>}
    <form onSubmit={submit} className="auth-form register-form" noValidate>
      <FacePhotoField required={photoRequired} onChange={(file, check) => { setPhoto(file); setFaceCheck(check); setErrors(x => ({ ...x, photo: undefined })); }} />
      {errors.photo && <small className="field-error" role="alert">{errors.photo}</small>}
      <div className="form-grid">
        <Field label="Nombre" required autoComplete="given-name" value={form.firstName || invitation?.firstName || ''} onChange={e => update('firstName', e.target.value)} error={errors.firstName} />
        <Field label="Apellido" required autoComplete="family-name" value={form.lastName || invitation?.lastName || ''} onChange={e => update('lastName', e.target.value)} error={errors.lastName} />
        <Field label="Correo" type="email" required autoComplete="email" value={email} readOnly={!!invitation} onChange={e => update('email', e.target.value)} error={errors.email} />
        <Field label="CI / documento" required minLength={5} value={form.documentNumber} onChange={e => update('documentNumber', e.target.value)} error={errors.documentNumber} />
        <Field label="Teléfono" type="tel" required autoComplete="tel" value={form.phone} onChange={e => update('phone', e.target.value)} error={errors.phone} />
      </div>
      {!errors.documentNumber && <small className="field-hint">CI con complemento o extensión, por ejemplo 1234567-1A o 1234567 LP. Se usa para verificar tu identidad.</small>}
      <Password label="Contraseña" value={form.password} onChange={v => update('password', v)} error={errors.password} hint="Mínimo 8 caracteres, con mayúscula, minúscula y número." />
      <Password label="Confirmar contraseña" value={form.confirmPassword} onChange={v => update('confirmPassword', v)} error={errors.confirmPassword} />
      <label className="check"><input type="checkbox" checked={form.terms} onChange={e => update('terms', e.target.checked)} /><span>Acepto los términos y el tratamiento necesario de mis datos.</span></label>
      {errors.terms && <small className="field-error" role="alert">{errors.terms}</small>}
      <Button busy={register.isPending} type="submit" block disabled={faceCheck.status === 'checking'}>{invitation ? 'Crear cuenta y aceptar' : 'Crear mi cuenta'}</Button>
    </form>
    <p className="auth-switch">¿Ya tienes cuenta? <Link to={invite ? `/login?invite=${encodeURIComponent(invite)}&email=${encodeURIComponent(email)}` : '/login'}>Iniciar sesión</Link></p>
  </Shell>;
}

export function Forgot() {
  const [email, setEmail] = useState(''); const forgot = useForgotPassword(); const [done, setDone] = useState(false);
  async function submit(e: FormEvent) { e.preventDefault(); try { await forgot.mutateAsync(email); setDone(true); } catch (e) { toast.error(message(e)); } }
  return <Shell title="Recupera tu acceso" copy="Te enviaremos un enlace seguro si el correo está registrado.">{done ? <div className="success-box"><CheckCircle2 /><h3>Revisa tu correo</h3><p>Si el correo está registrado, recibirás un enlace válido por 30 minutos y de un solo uso. Revisa también la carpeta de spam.</p><Link className="button" to="/login">Volver a ingresar</Link></div> : <form className="auth-form" onSubmit={submit}><Field label="Correo electrónico" type="email" required autoComplete="email" value={email} onChange={e => setEmail(e.target.value)} /><Button busy={forgot.isPending} type="submit" block>Enviar enlace</Button></form>}</Shell>;
}

export function Reset() {
  const [params] = useSearchParams(); const token = params.get('token') || '';
  const [password, setPassword] = useState(''); const [confirmPassword, setConfirm] = useState('');
  const reset = useResetPassword(); const [done, setDone] = useState(false); const [error, setError] = useState('');
  async function submit(e: FormEvent) {
    e.preventDefault();
    if (password.length < 8 || !/[A-Z]/.test(password) || !/[a-z]/.test(password) || !/\d/.test(password)) return setError('Mínimo 8 caracteres, con mayúscula, minúscula y número.');
    if (password !== confirmPassword) return setError('Las contraseñas no coinciden.');
    try { await reset.mutateAsync({ token, password, confirmPassword }); setDone(true); } catch (e) { toast.error(message(e)); }
  }
  return <Shell title="Nueva contraseña" copy="Crea una contraseña segura para tu cuenta.">{done ? <div className="success-box"><CheckCircle2 /><h3>Contraseña actualizada correctamente</h3><Link className="button" to="/login">Iniciar sesión</Link></div> : !token ? <div className="success-box error-box"><h3>Enlace inválido</h3><p>Solicita un nuevo correo de recuperación.</p><Link to="/forgot-password">Solicitar otro enlace</Link></div> : <form className="auth-form" onSubmit={submit} noValidate><Password label="Nueva contraseña" value={password} onChange={v => { setPassword(v); setError(''); }} hint="Mínimo 8 caracteres, con mayúscula, minúscula y número." /><Password label="Confirmar contraseña" value={confirmPassword} onChange={v => { setConfirm(v); setError(''); }} error={error} /><Button busy={reset.isPending} type="submit" block>Actualizar contraseña</Button></form>}</Shell>;
}
