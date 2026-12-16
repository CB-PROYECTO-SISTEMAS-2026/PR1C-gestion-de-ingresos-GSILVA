import { FormEvent, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { Camera, IdCard, Lock, LockKeyhole, Mail, Save, ShieldCheck } from 'lucide-react';
import { toast } from 'sonner';
import { useCompleteDocument, useCurrentUser, usePhotoHistory, useProfile, useUpdatePhoto, useUpdateProfile } from '../api/queries';
import { ApiError } from '../api/client';
import { documentError } from '../api/format';
import { dateTimeShort, longDate, roleLabel } from '../api/ops';
import AppShell from '../components/AppShell';
import FacePhotoField, { type FaceCheck } from '../components/FacePhotoField';
import { Button, Callout, Field, PageHeader, Pill, State } from '../components/ui';

const errorText = (e: unknown, fallback: string) => e instanceof ApiError ? e.message : fallback;
const MODE_LABEL: Record<string, string> = { INITIAL: 'Foto inicial', FREE: 'Cambio libre', AUTHORIZED: 'Cambio autorizado por soporte' };

export default function Profile() {
  const { data: p, isLoading, isError } = useProfile();
  const { data: session } = useCurrentUser();
  const update = useUpdateProfile();
  const photo = useUpdatePhoto();
  const completeDocument = useCompleteDocument();
  const history = usePhotoHistory();
  const [form, setForm] = useState({ firstName: '', lastName: '', phone: '' });
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [ci, setCi] = useState('');
  const [ciError, setCiError] = useState('');
  const [newPhoto, setNewPhoto] = useState<File>();
  const [faceCheck, setFaceCheck] = useState<FaceCheck>({ status: 'idle', message: '' });
  const [changingPhoto, setChangingPhoto] = useState(false);
  useEffect(() => { if (p) setForm({ firstName: p.firstName, lastName: p.lastName, phone: p.phone || '' }); }, [p]);
  if (isLoading) return <AppShell><State /></AppShell>;
  if (isError || !p) return <AppShell><State type="error">No se pudo cargar tu perfil.</State></AppShell>;
  const policy = p.photoPolicy;
  const locked = !!policy?.locked;
  const isAdmin = p.globalRole === 'ADMIN';

  async function submit(e: FormEvent) {
    e.preventDefault();
    const next: Record<string, string> = {};
    if (form.firstName.trim().length < 2) next.firstName = 'Mínimo 2 caracteres.';
    if (form.lastName.trim().length < 2) next.lastName = 'Mínimo 2 caracteres.';
    if (!/^\+?[0-9\s-]{7,20}$/.test(form.phone)) next.phone = 'Ingresa un teléfono válido.';
    setErrors(next);
    if (Object.keys(next).length) return;
    try { await update.mutateAsync(form); toast.success('Perfil actualizado.'); } catch (e) { toast.error(errorText(e, 'No se pudo actualizar.')); }
  }
  async function saveDocument(e: FormEvent) {
    e.preventDefault();
    const error = documentError(ci);
    setCiError(error);
    if (error) return;
    try { await completeDocument.mutateAsync(ci); toast.success('CI registrado. Ya puedes comprar y operar con tu cuenta.'); } catch (e) { setCiError(errorText(e, 'No se pudo registrar el CI.')); }
  }
  async function savePhoto() {
    if (!newPhoto) return;
    try { await photo.mutateAsync(newPhoto); toast.success('Fotografía actualizada. La anterior queda en tu historial.'); setChangingPhoto(false); setNewPhoto(undefined); history.refetch(); }
    catch (e) { toast.error(errorText(e, 'No se pudo subir la fotografía.')); }
  }

  return <AppShell><div className="s2-page ds-stack">
    <PageHeader eyebrow="MI CUENTA" title="Perfil personal" description="Una cuenta global para todos tus eventos y asignaciones." />
    {!p.documentNumber && <Callout tone="warning" title="Completa tu CI">Tu cuenta se creó antes de que el CI fuera obligatorio. Lo necesitas para comprar entradas, ingresar, usar tu billetera y recibir devoluciones o liquidaciones.</Callout>}
    <section className="profile-grid">
      <aside className="profile-photo s2-panel">
        <div className="avatar-large">{p.photo?.url ? <img src={p.photo.url} alt="Tu fotografía de perfil" /> : <span>{p.firstName[0]}</span>}</div>
        <h2>{p.firstName} {p.lastName}</h2>
        <span className="profile-role">{isAdmin ? 'Administración QPass' : session?.currentAssignment ? roleLabel(session.currentAssignment.role, session.currentAssignment.scope) : 'Asistente'}</span>
        {locked ? <Callout tone="warning" title="Fotografía bloqueada">{policy!.reason} <Link className="s2-text" to="/support?category=PHOTO">Solicitar cambio a soporte</Link></Callout>
          : policy?.exceptionUntil ? <Callout tone="success" title="Cambio autorizado">Soporte autorizó un cambio hasta el {longDate(policy.exceptionUntil)}.</Callout>
          : <small className="ds-muted">Se bloquea 24 h antes de un evento con entrada aprobada y durante el evento.</small>}
        {!changingPhoto ? <Button variant="secondary" disabled={locked} onClick={() => setChangingPhoto(true)}><Camera size={16} aria-hidden />{p.photo ? 'Cambiar fotografía' : 'Agregar fotografía'}</Button> : null}
        {!!history.data?.length && <div className="photo-history"><small className="ds-muted">Historial de fotografías</small><div>{history.data.slice(0, 6).map(row => <figure key={row.id} title={`${MODE_LABEL[row.mode] || row.mode} · ${dateTimeShort(row.created_at)}`}><img src={row.new_asset.url} alt="" /><figcaption>{dateTimeShort(row.created_at)}</figcaption></figure>)}</div></div>}
      </aside>
      <div className="ds-stack">
        {changingPhoto && <section className="s2-panel ds-stack"><h2 style={{ margin: 0 }}>Nueva fotografía</h2><FacePhotoField required={!isAdmin} onChange={(file, check) => { setNewPhoto(file); setFaceCheck(check); }} /><div className="s2-row-actions"><Button busy={photo.isPending} disabled={!newPhoto || faceCheck.status === 'checking'} onClick={() => void savePhoto()}>Guardar fotografía</Button><Button variant="ghost" onClick={() => { setChangingPhoto(false); setNewPhoto(undefined); }}>Cancelar</Button></div></section>}
        {!p.documentNumber && <form className="s2-panel ds-stack" onSubmit={saveDocument} noValidate><div className="ds-row"><IdCard aria-hidden /><h2 style={{ margin: 0 }}>Registrar CI</h2></div><Field label="CI / documento" required value={ci} onChange={e => { setCi(e.target.value); setCiError(''); }} error={ciError} hint="Por ejemplo 1234567, 1234567-1A o 1234567 LP. Una vez registrado solo soporte puede corregirlo." /><Button type="submit" busy={completeDocument.isPending}>Registrar CI</Button></form>}
        <form className="profile-form s2-panel" onSubmit={submit} noValidate>
          <div className="form-grid">
            <Field label="Nombre" required value={form.firstName} onChange={e => setForm({ ...form, firstName: e.target.value })} error={errors.firstName} />
            <Field label="Apellido" required value={form.lastName} onChange={e => setForm({ ...form, lastName: e.target.value })} error={errors.lastName} />
            <Field label="Teléfono" required value={form.phone} onChange={e => setForm({ ...form, phone: e.target.value })} error={errors.phone} />
            <Field label="CI / documento" value={p.documentNumber || 'Pendiente de registrar'} disabled />
          </div>
          <label className="read-field"><span>Correo electrónico</span><div><Mail aria-hidden />{p.email}<LockKeyhole aria-hidden /></div><small>El correo y el CI identifican tu cuenta: para corregirlos crea un caso de soporte.</small></label>
          <div className="profile-security"><ShieldCheck aria-hidden /><div><b>Sesión protegida</b><p>La autorización se valida en el servidor mediante cookie HttpOnly. Tu fotografía solo la ve el personal que verifica tu identidad.</p></div></div>
          <div className="ds-between"><Pill tone={p.documentNumber ? 'success' : 'warning'}>{p.documentNumber ? <><Lock size={11} aria-hidden /> Identidad completa</> : 'Identidad incompleta'}</Pill><Button busy={update.isPending} type="submit"><Save size={16} aria-hidden />Guardar cambios</Button></div>
        </form>
      </div>
    </section>
  </div></AppShell>;
}
