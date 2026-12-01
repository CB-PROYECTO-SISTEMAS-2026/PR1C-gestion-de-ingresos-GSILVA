import { Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import * as nodemailer from 'nodemailer';

@Injectable()
export class MailService {
  private readonly transporter;
  constructor(private readonly config: ConfigService) {
    this.transporter = nodemailer.createTransport({
      host: config.get('SMTP_HOST', 'localhost'), port: Number(config.get('SMTP_PORT', 1025)), secure: false,
    });
  }
  async sendPasswordReset(email: string, token: string) {
    const url = `${this.config.get('APP_URL', 'http://localhost:5173')}/reset-password?token=${encodeURIComponent(token)}`;
    await this.transporter.sendMail({
      from: this.config.get('MAIL_FROM', 'UMA <no-reply@uma.local>'), to: email,
      subject: 'Restablece tu contraseña · Gestión de Ingresos',
      text: `Recibimos una solicitud para restablecer tu contraseña. Abre este enlace (válido 30 minutos): ${url}`,
      html: `<div style="font-family:Arial;background:#070A12;color:#F7F8FC;padding:32px;border-radius:18px"><h1>Restablece tu contraseña</h1><p>El enlace es válido por 30 minutos.</p><a style="display:inline-block;background:#7C5CFC;color:white;padding:12px 18px;border-radius:10px;text-decoration:none" href="${url}">Crear nueva contraseña</a><p>Si no fuiste tú, ignora este correo.</p></div>`,
    });
  }
  async sendTicketInvitation(email: string, name: string, eventName: string, token: string) {
    const url = `${this.config.get('APP_URL', 'http://localhost:5173')}/register?invite=${encodeURIComponent(token)}&email=${encodeURIComponent(email)}`;
    const loginUrl = `${this.config.get('APP_URL', 'http://localhost:5173')}/login?invite=${encodeURIComponent(token)}&email=${encodeURIComponent(email)}`;
    await this.transporter.sendMail({
      from: this.config.get('MAIL_FROM', 'UMA <no-reply@uma.local>'), to: email,
      subject: `Te invitaron a ${eventName} · UMA`,
      text: `Hola ${name}. Tienes una entrada asignada para ${eventName}. Si aún no tienes cuenta, completa tu registro con CI, teléfono, contraseña y foto en ${url}. Si ya tienes cuenta, inicia sesión en ${loginUrl} para reclamar la invitación. La entrada será válida solo si se aprueba el pago. Este enlace vence en 30 días.`,
    });
  }
  async sendWalletExpirationWarning(email: string, name: string, eventName: string, amount: string, expiresAt: Date) {
    const escape = (value: string) => value.replace(/[&<>"']/g, (char) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[char]!);
    const safeName = escape(name), safeEvent = escape(eventName), safeAmount = escape(amount);
    const date = new Intl.DateTimeFormat('es-BO', { dateStyle: 'long', timeZone: 'America/La_Paz' }).format(expiresAt);
    await this.transporter.sendMail({
      from: this.config.get('MAIL_FROM', 'UMA <no-reply@uma.local>'), to: email,
      subject: `Tu saldo vencerá pronto · ${eventName}`,
      text: `Hola ${name}. Tienes Bs ${amount} de saldo remanente del evento ${eventName}. Este saldo vencerá el ${date}.`,
      html: `<div style="font-family:Arial;background:#070A12;color:#F7F8FC;padding:32px;border-radius:18px"><h1>Tu saldo vencerá pronto</h1><p>Hola ${safeName}. Aún tienes <strong>Bs ${safeAmount}</strong> de saldo remanente del evento <strong>${safeEvent}</strong>.</p><p>Fecha de vencimiento: <strong>${date}</strong> (30 días después del evento).</p></div>`,
    });
  }
}
