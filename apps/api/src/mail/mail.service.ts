import { Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { createEmailProvider, type EmailProvider } from './mail-provider';
import { templates } from './mail-templates';

export const STAFF_ROLE_LABEL: Record<string, string> = {
  BUSINESS_USER: 'Representante de negocio', RECARGADOR: 'Recargador', SUPERVISOR_ACCESOS: 'Supervisor de accesos', SUPERVISOR_MANILLAS: 'Supervisor de manillas', REFUND_OPERATOR: 'Operador de devoluciones', HELPER: 'Ayudante',
};

/**
 * Fachada de correo transaccional. El proveedor (Mailpit, Brevo SMTP, Resend…) se elige por entorno
 * en `createEmailProvider`; los servicios de negocio solo llaman a estos métodos.
 */
@Injectable()
export class MailService {
  private readonly logger = new Logger(MailService.name);
  private readonly provider: EmailProvider;
  constructor(private readonly config: ConfigService) {
    this.provider = createEmailProvider(key => config.get<string>(key));
  }

  private appUrl(path: string) { return `${(this.config.get('APP_URL') || 'http://localhost:5173').replace(/\/$/, '')}${path}`; }
  private async send(to: string, message: { subject: string; html: string; text: string }) {
    await this.provider.send({ ...message, to, from: this.config.get('MAIL_FROM', 'QPass <no-reply@qpass.local>'), replyTo: this.config.get('MAIL_REPLY_TO') || undefined });
  }
  /** Envío que no debe interrumpir la operación principal: el fallo queda en el log sin datos sensibles. */
  async sendSafely(label: string, work: () => Promise<void>) {
    try { await work(); return true; }
    catch (error) { this.logger.warn(`No se pudo enviar el correo "${label}" por ${this.provider.name}: ${error instanceof Error ? error.message : 'error desconocido'}`); return false; }
  }

  status() { return { provider: this.provider.name, external: this.provider.external, from: this.config.get('MAIL_FROM', 'QPass <no-reply@qpass.local>') }; }

  sendPasswordReset(email: string, token: string) {
    return this.send(email, templates.passwordReset(this.appUrl(`/reset-password?token=${encodeURIComponent(token)}`)));
  }
  sendTicketInvitation(email: string, name: string, eventName: string, token: string, extra: { buyerName?: string; confirmed?: boolean; startsAt?: Date; color?: string | null } = {}) {
    return this.send(email, templates.ticketInvitation({ name, eventName, url: this.appUrl(`/invitacion?token=${encodeURIComponent(token)}`), confirmed: !!extra.confirmed, buyerName: extra.buyerName, startsAt: extra.startsAt, color: extra.color }));
  }
  sendTicketConfirmed(email: string, input: { name: string; eventName: string; ticketType: string; startsAt: Date; color?: string | null }) {
    return this.send(email, templates.ticketConfirmed({ ...input, url: this.appUrl('/mis-entradas') }));
  }
  sendStaffInvitation(email: string, input: { name: string; roleKey: string; eventName: string; token: string }) {
    return this.send(email, templates.staffInvitation({ name: input.name, roleLabel: STAFF_ROLE_LABEL[input.roleKey] || input.roleKey, eventName: input.eventName, url: this.appUrl(`/invitacion?token=${encodeURIComponent(input.token)}`) }));
  }
  sendHelperInvitation(email: string, input: { name: string; businessName: string; storeName: string; eventName: string; token: string }) {
    return this.send(email, templates.helperInvitation({ ...input, url: this.appUrl(`/invitacion?token=${encodeURIComponent(input.token)}`) }));
  }
  sendPointsExpiring(email: string, input: { name: string; eventName: string; balance: string; expiresAt: Date; color?: string | null }) {
    return this.send(email, templates.pointsExpiring({ ...input, url: this.appUrl('/mi-billetera') }));
  }
  sendSupportUpdate(email: string, input: { name: string; code: string; subject: string; status: string; note?: string | null }) {
    return this.send(email, templates.supportUpdate({ ...input, url: this.appUrl('/support') }));
  }
}
