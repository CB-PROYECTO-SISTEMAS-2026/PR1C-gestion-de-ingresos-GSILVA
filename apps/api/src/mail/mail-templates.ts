import type { MailMessage } from './mail-provider';

/** Plantillas transaccionales QPass: tablas e estilos en línea para que se vean bien en Gmail, Outlook y móviles. */
const escape = (value: string) => value.replace(/[&<>"']/g, char => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[char]!);
const safeColor = (value?: string | null) => /^#[0-9a-f]{6}$/i.test(value || '') ? value! : '#7c5cfc';

type Layout = {
  preheader: string; eyebrow: string; title: string; paragraphs: string[];
  action?: { label: string; url: string }; facts?: [string, string][]; note?: string; color?: string | null;
};

function layout(input: Layout) {
  const color = safeColor(input.color);
  const facts = input.facts?.length ? `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="margin:22px 0;border-collapse:separate;border-spacing:0;background:#f5f6fb;border-radius:14px">${input.facts.map(([label, value]) => `<tr><td style="padding:10px 18px;font:500 12px/1.4 Arial,sans-serif;color:#6b7186;text-transform:uppercase;letter-spacing:1px;width:40%">${escape(label)}</td><td style="padding:10px 18px;font:600 15px/1.4 Arial,sans-serif;color:#141826">${escape(value)}</td></tr>`).join('')}</table>` : '';
  const action = input.action ? `<table role="presentation" cellpadding="0" cellspacing="0" style="margin:28px 0 8px"><tr><td style="border-radius:12px;background:${color}"><a href="${escape(input.action.url)}" style="display:inline-block;padding:15px 28px;font:700 15px Arial,sans-serif;color:#ffffff;text-decoration:none;border-radius:12px">${escape(input.action.label)}</a></td></tr></table><p style="margin:10px 0 0;font:12px/1.6 Arial,sans-serif;color:#8a90a3">¿El botón no funciona? Copia este enlace en tu navegador:<br><span style="word-break:break-all;color:#4b5168">${escape(input.action.url)}</span></p>` : '';
  const html = `<!doctype html><html lang="es"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="color-scheme" content="light"><title>${escape(input.title)}</title></head>
<body style="margin:0;padding:0;background:#eceef6">
<span style="display:none!important;opacity:0;color:transparent;height:0;width:0;overflow:hidden">${escape(input.preheader)}</span>
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:#eceef6;padding:28px 12px"><tr><td align="center">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:600px;background:#ffffff;border-radius:22px;overflow:hidden;box-shadow:0 18px 50px rgba(20,24,38,.12)">
<tr><td style="background:#070a12;background-image:linear-gradient(120deg,#070a12 0%,#1b1440 55%,${color} 140%);padding:30px 34px">
<table role="presentation" cellpadding="0" cellspacing="0"><tr><td style="width:34px;height:34px;border-radius:10px;background:${color};text-align:center;font:700 18px/34px Arial,sans-serif;color:#fff">Q</td><td style="padding-left:10px;font:700 20px Arial,sans-serif;color:#ffffff;letter-spacing:-.5px">QPass <span style="font:600 10px Arial,sans-serif;color:#a8b0c3;letter-spacing:2px">EVENTS</span></td></tr></table>
<p style="margin:26px 0 6px;font:700 11px Arial,sans-serif;letter-spacing:3px;color:#a8b0c3">${escape(input.eyebrow)}</p>
<h1 style="margin:0;font:700 26px/1.25 Arial,sans-serif;color:#ffffff">${escape(input.title)}</h1></td></tr>
<tr><td style="padding:30px 34px 34px">
${input.paragraphs.map(p => `<p style="margin:0 0 14px;font:16px/1.65 Arial,sans-serif;color:#2b3045">${escape(p)}</p>`).join('')}
${facts}${action}
${input.note ? `<p style="margin:24px 0 0;padding:14px 16px;border-left:3px solid ${color};background:#f7f7fc;font:13px/1.6 Arial,sans-serif;color:#4b5168">${escape(input.note)}</p>` : ''}
</td></tr>
<tr><td style="padding:20px 34px;background:#f5f6fb;font:12px/1.6 Arial,sans-serif;color:#8a90a3">QPass · Tu pase a cada evento. Correo automático: no respondas a este mensaje. Si no esperabas este correo, puedes ignorarlo.</td></tr>
</table></td></tr></table></body></html>`;
  const text = [input.title, '', ...input.paragraphs, ...(input.facts ?? []).map(([l, v]) => `${l}: ${v}`), input.action ? `\n${input.action.label}: ${input.action.url}` : '', input.note ? `\n${input.note}` : '', '\n— QPass · Gestión de Ingresos'].join('\n');
  return { html, text };
}

const date = (value: Date) => new Intl.DateTimeFormat('es-BO', { dateStyle: 'long', timeStyle: 'short', timeZone: 'America/La_Paz' }).format(value);
type Template = Omit<MailMessage, 'to'>;

export const templates = {
  passwordReset(url: string): Template {
    return { subject: 'Restablece tu contraseña · QPass', ...layout({ preheader: 'Enlace válido por 30 minutos.', eyebrow: 'SEGURIDAD DE LA CUENTA', title: 'Restablece tu contraseña', paragraphs: ['Recibimos una solicitud para restablecer la contraseña de tu cuenta QPass.', 'El enlace funciona una sola vez y vence en 30 minutos.'], action: { label: 'Crear nueva contraseña', url }, note: 'Si no fuiste tú, ignora este correo: tu contraseña actual sigue funcionando.' }) };
  },
  ticketInvitation(input: { name: string; eventName: string; buyerName?: string; url: string; confirmed: boolean; startsAt?: Date; color?: string | null }): Template {
    return { subject: `Has recibido una entrada para ${input.eventName}`, ...layout({
      preheader: `${input.buyerName || 'Alguien'} compró una entrada a tu nombre.`, eyebrow: 'INVITACIÓN DE ENTRADA', title: `Has recibido una entrada para ${input.eventName}`, color: input.color,
      paragraphs: [`Hola ${input.name}.`, `${input.buyerName ? `${input.buyerName} compró` : 'Se compró'} una entrada a tu nombre. Acepta la invitación para vincularla a tu cuenta QPass: si aún no tienes una, la crearás con tu CI, teléfono, contraseña y fotografía.`, input.confirmed ? 'El pago ya fue aprobado: tu entrada está confirmada.' : 'La entrada será válida cuando se apruebe el pago de la compra.'],
      facts: [['Evento', input.eventName], ...(input.startsAt ? [['Fecha', date(input.startsAt)] as [string, string]] : [])],
      action: { label: 'Aceptar invitación', url: input.url }, note: 'El enlace es personal, de un solo uso y vence en 30 días. Tu fotografía se usará para verificar tu identidad en el evento.' }) };
  },
  ticketConfirmed(input: { name: string; eventName: string; ticketType: string; url: string; startsAt: Date; color?: string | null }): Template {
    return { subject: `Tu entrada para ${input.eventName} está confirmada`, ...layout({
      preheader: 'Pago aprobado. Tu acceso está listo.', eyebrow: 'ENTRADA CONFIRMADA', title: '¡Todo listo! Tu entrada está confirmada', color: input.color,
      paragraphs: [`Hola ${input.name}, el pago fue aprobado y la entrada ya figura en tu cuenta.`, 'Lleva tu documento de identidad: el personal comparará tu rostro con la fotografía de tu perfil.'],
      facts: [['Evento', input.eventName], ['Entrada', input.ticketType], ['Inicio', date(input.startsAt)]], action: { label: 'Ver mis entradas', url: input.url } }) };
  },
  staffInvitation(input: { name: string; roleLabel: string; eventName: string; url: string }): Template {
    return { subject: `Invitación al personal QPASS · ${input.eventName}`, ...layout({
      preheader: `Te invitaron como ${input.roleLabel}.`, eyebrow: 'PERSONAL QPASS', title: 'Te invitamos a formar parte del equipo',
      paragraphs: [`Hola ${input.name}.`, `Administración QPass te invitó a trabajar como ${input.roleLabel} en ${input.eventName}.`, 'Completa tu cuenta definiendo tu propia contraseña. Nadie más la conoce: QPass nunca envía contraseñas por correo.'],
      facts: [['Rol', input.roleLabel], ['Evento', input.eventName]], action: { label: 'Completar mi cuenta', url: input.url }, note: 'La invitación es de un solo uso y vence en 7 días.' }) };
  },
  helperInvitation(input: { name: string; businessName: string; storeName: string; eventName: string; url: string }): Template {
    return { subject: `${input.businessName} te invitó como ayudante`, ...layout({
      preheader: `Tienda ${input.storeName} · ${input.eventName}.`, eyebrow: 'AYUDANTE DE NEGOCIO', title: `Únete a ${input.businessName}`,
      paragraphs: [`Hola ${input.name}.`, `${input.businessName} te invitó a cobrar con puntos en su tienda durante ${input.eventName}.`, 'Completa tu cuenta con tu CI, teléfono, contraseña y fotografía para empezar.'],
      facts: [['Negocio', input.businessName], ['Tienda', input.storeName], ['Evento', input.eventName]], action: { label: 'Aceptar invitación', url: input.url }, note: 'La invitación es de un solo uso y vence en 7 días.' }) };
  },
  pointsExpiring(input: { name: string; eventName: string; balance: string; expiresAt: Date; url: string; color?: string | null }): Template {
    return { subject: `Tus puntos de ${input.eventName} vencen pronto`, ...layout({
      preheader: `${input.balance} pts vencen el ${date(input.expiresAt)}.`, eyebrow: 'BILLETERA DEL EVENTO', title: 'Tus puntos están por vencer', color: input.color,
      paragraphs: [`Hola ${input.name}. Tu billetera de ${input.eventName} todavía tiene saldo.`, 'Los puntos solo sirven en este evento. Al vencer, el saldo restante expira y queda registrado en tu historial.'],
      facts: [['Saldo', `${input.balance} pts`], ['Vence', date(input.expiresAt)]], action: { label: 'Ver mi billetera', url: input.url }, note: 'Mientras no venzan, puedes solicitar la devolución presencial del saldo en los puntos autorizados del evento.' }) };
  },
  supportUpdate(input: { name: string; code: string; subject: string; status: string; note?: string | null; url: string }): Template {
    return { subject: `Caso ${input.code}: ${input.status}`, ...layout({
      preheader: `Actualización de tu caso ${input.code}.`, eyebrow: 'SOPORTE QPASS', title: `Tu caso ${input.code} fue actualizado`,
      paragraphs: [`Hola ${input.name}.`, `Administración actualizó tu caso "${input.subject}".`, ...(input.note ? [`Respuesta: ${input.note}`] : [])],
      facts: [['Caso', input.code], ['Estado', input.status]], action: { label: 'Ver mi caso', url: input.url } }) };
  },
};
