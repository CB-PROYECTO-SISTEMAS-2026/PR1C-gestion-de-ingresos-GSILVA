import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { CalendarDays, MailCheck, ShieldAlert, Store, Ticket, UserRoundCheck } from 'lucide-react';
import { toast } from 'sonner';
import PublicNav from '../components/PublicNav';
import { Button, Callout, EmptyState, Skeleton } from '../components/ui';
import { useCurrentUser } from '../api/queries';
import { errorText, longDate, roleLabel, useAcceptInvitation, useInvitationPreview } from '../api/ops';
import { eventTheme } from '../api/event-theme';
import { publicImageUrl } from '../api/media-url';

/** Destino del enlace del correo: muestra qué se acepta y guía a crear cuenta, iniciar sesión o aceptar. */
export default function InvitationPage() {
  const [params] = useSearchParams();
  const token = params.get('token') || '';
  const preview = useInvitationPreview(token);
  const { data: session } = useCurrentUser();
  const accept = useAcceptInvitation();
  const nav = useNavigate();
  const data = preview.data;
  const sameAccount = !!session && !!data && session.user.email.toLowerCase() === data.email.toLowerCase();
  const query = `invite=${encodeURIComponent(token)}&email=${encodeURIComponent(data?.email || '')}`;

  async function confirm() {
    try { const result = await accept.mutateAsync(token); toast.success(result.message); nav(result.kind === 'TICKET' ? '/my-tickets' : '/select-event'); }
    catch (error) { toast.error(errorText(error)); }
  }

  const Icon = data?.kind === 'TICKET' ? Ticket : data?.kind === 'HELPER' ? Store : UserRoundCheck;
  return <><PublicNav /><main className="public-page invitation-page">
    {!/^[a-f0-9]{64}$/i.test(token) ? <EmptyState icon={ShieldAlert} title="Enlace de invitación incompleto" description="Abre el enlace completo que recibiste por correo." /> : preview.isLoading ? <Skeleton height={360} /> : preview.isError || !data ? <EmptyState icon={ShieldAlert} title="Invitación no encontrada" description={errorText(preview.error, 'El enlace no existe o fue reemplazado por un envío más reciente.')} /> : <section className="invitation-card event-workspace" style={data.event ? eventTheme(data.event) : undefined}>
      {data.event?.media_assets_events_banner_asset_idTomedia_assets?.url && <img className="invitation-banner" src={publicImageUrl(data.event.media_assets_events_banner_asset_idTomedia_assets.url, 1200)} alt="" />}
      <div className="invitation-body">
        <span className="invitation-icon"><Icon aria-hidden /></span>
        <small className="invitation-eyebrow">{data.kind === 'TICKET' ? 'INVITACIÓN DE ENTRADA' : data.kind === 'STAFF' ? 'PERSONAL QPASS' : 'AYUDANTE DE NEGOCIO'}</small>
        <h1>{data.kind === 'TICKET' ? `Has recibido una entrada para ${data.event?.name}` : data.kind === 'STAFF' ? `Te invitaron como ${roleLabel(data.roleKey)}` : `${data.business?.name} te invitó como ayudante`}</h1>
        <div className="invitation-facts">
          {data.event && <span><CalendarDays size={16} aria-hidden />{data.event.name} · {longDate(data.event.start_at)}</span>}
          {data.ticketType && <span><Ticket size={16} aria-hidden />Entrada {data.ticketType}{data.invitedBy ? ` · comprada por ${data.invitedBy}` : ''}</span>}
          {data.store && <span><Store size={16} aria-hidden />Tienda {data.store.name}</span>}
          <span><MailCheck size={16} aria-hidden />Para {data.email}</span>
        </div>
        {data.state !== 'PENDIENTE' ? <Callout tone={data.state === 'ACEPTADA' ? 'success' : 'warning'} title={data.state === 'ACEPTADA' ? 'Invitación ya aceptada' : 'Invitación no disponible'}>{data.state === 'ACEPTADA' ? 'Inicia sesión para ver tu cuenta.' : 'Venció o fue revocada. Pide un reenvío a quien te invitó.'}</Callout>
          : sameAccount ? <div className="ds-stack"><Callout tone="success" title={`Sesión iniciada como ${session!.user.firstName}`}>Acepta para {data.kind === 'TICKET' ? 'vincular la entrada a tu cuenta' : 'activar tu rol'}.</Callout><Button size="lg" busy={accept.isPending} onClick={() => void confirm()}>Aceptar invitación</Button></div>
          : session ? <Callout tone="warning" title="Sesión con otra cuenta">Esta invitación es para {data.email}. Cierra sesión e ingresa con esa cuenta.</Callout>
          : data.accountExists ? <div className="ds-stack"><p className="ds-muted">Ya existe una cuenta QPass con este correo. Inicia sesión para aceptar.</p><Link className="button btn-lg" to={`/login?${query}`}>Iniciar sesión y aceptar</Link></div>
          : <div className="ds-stack"><p className="ds-muted">Crea tu cuenta con tu CI, teléfono, contraseña propia{data.photoRequired ? ' y fotografía' : ''}. {data.kind === 'TICKET' ? 'La entrada quedará vinculada automáticamente.' : 'Tu rol se activará al terminar.'}</p><Link className="button btn-lg" to={`/register?${query}`}>Crear cuenta y aceptar</Link></div>}
        <small className="ds-muted">El enlace es personal, de un solo uso y vence el {longDate(data.expiresAt)}.</small>
      </div>
    </section>}
  </main></>;
}
