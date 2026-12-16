import { Logger } from '@nestjs/common';
import * as nodemailer from 'nodemailer';

export type MailMessage = { to: string; subject: string; html: string; text: string };

/** Contrato único de envío. Cambiar de proveedor es cambiar variables de entorno, no código de negocio. */
export interface EmailProvider {
  readonly name: string;
  /** `true` cuando el proveedor entrega correo real a Internet (no Mailpit ni consola). */
  readonly external: boolean;
  send(message: MailMessage & { from: string; replyTo?: string }): Promise<void>;
}

/** SMTP genérico: Mailpit en desarrollo, Brevo / Mailjet / cualquier relay autenticado en demo o producción. */
export class SmtpEmailProvider implements EmailProvider {
  readonly name: string;
  readonly external: boolean;
  private readonly transporter: nodemailer.Transporter;
  constructor(options: { host: string; port: number; secure: boolean; user?: string; pass?: string; label?: string }) {
    this.name = options.label || `smtp:${options.host}`;
    this.external = !['localhost', '127.0.0.1', 'mailpit'].includes(options.host);
    this.transporter = nodemailer.createTransport({
      host: options.host, port: options.port, secure: options.secure,
      // STARTTLS obligatorio para relays externos: las credenciales nunca viajan en claro.
      requireTLS: this.external && !options.secure,
      auth: options.user ? { user: options.user, pass: options.pass } : undefined,
      connectionTimeout: 10_000, greetingTimeout: 10_000, socketTimeout: 20_000,
    });
  }
  async send(message: MailMessage & { from: string; replyTo?: string }) { await this.transporter.sendMail(message); }
}

/** API HTTP de Resend (alternativa sin SMTP). Requiere dominio verificado para enviar a terceros. */
export class ResendEmailProvider implements EmailProvider {
  readonly name = 'resend';
  readonly external = true;
  constructor(private readonly apiKey: string) {}
  async send(message: MailMessage & { from: string; replyTo?: string }) {
    const response = await fetch('https://api.resend.com/emails', {
      method: 'POST', headers: { Authorization: `Bearer ${this.apiKey}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({ from: message.from, to: [message.to], subject: message.subject, html: message.html, text: message.text, reply_to: message.replyTo }),
      signal: AbortSignal.timeout(15_000),
    });
    if (!response.ok) throw new Error(`Resend respondió ${response.status}`);
  }
}

/** Solo desarrollo/pruebas sin Mailpit: registra destinatario y asunto, nunca el cuerpo (contiene enlaces con token). */
export class LogEmailProvider implements EmailProvider {
  readonly name = 'log';
  readonly external = false;
  private readonly logger = new Logger('MailLog');
  // Solo desarrollo (prohibido en producción): muestra el enlace para poder seguir el flujo sin buzón.
  async send(message: MailMessage) {
    const links = [...new Set(message.text.match(/https?:\/\/\S+/g) ?? [])];
    this.logger.log(`Correo simulado → ${message.to} · ${message.subject}${links.length ? `\n  Enlace: ${links.join('\n  Enlace: ')}` : ''}`);
  }
}

export function createEmailProvider(env: (key: string) => string | undefined): EmailProvider {
  const provider = (env('MAIL_PROVIDER') || 'smtp').toLowerCase();
  if (provider === 'log') {
    if (env('NODE_ENV') === 'production') throw new Error('MAIL_PROVIDER=log no se permite en producción.');
    return new LogEmailProvider();
  }
  if (provider === 'resend') {
    const key = env('RESEND_API_KEY');
    if (!key) throw new Error('MAIL_PROVIDER=resend requiere RESEND_API_KEY.');
    return new ResendEmailProvider(key);
  }
  const host = env('SMTP_HOST') || 'localhost';
  const port = Number(env('SMTP_PORT') || 1025);
  return new SmtpEmailProvider({ host, port, secure: env('SMTP_SECURE') === 'true' || port === 465, user: env('SMTP_USER') || undefined, pass: env('SMTP_PASS') || undefined, label: env('MAIL_PROVIDER_LABEL') });
}
