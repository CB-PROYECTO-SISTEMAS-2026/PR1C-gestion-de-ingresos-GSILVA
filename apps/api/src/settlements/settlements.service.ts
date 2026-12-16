import { BadRequestException, ConflictException, ForbiddenException, Injectable, NotFoundException } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { PDFDocument, StandardFonts, rgb } from 'pdf-lib';
import { PrismaService } from '../prisma/prisma.service';
import { serialize } from '../common/serialize';
import { assertIdentityComplete, maskDocument } from '../common/identity';
import { recordAudit } from '../audit/audit.service';
import { openCashSession } from '../cash/cash-session';
import { POINTS_PER_BOB } from '../wallet/wallet-spending';
import { effectiveEventStatus } from '../common/operation-window';

type Tx = Prisma.TransactionClient;
const zero = () => new Prisma.Decimal(0);

/** Comisión QPass: 0 hasta que se defina una política. Se configura con SETTLEMENT_COMMISSION_RATE (0 ≤ r < 1). */
export function commissionRate() {
  const value = Number(process.env.SETTLEMENT_COMMISSION_RATE || '0');
  return Number.isFinite(value) && value >= 0 && value < 1 ? new Prisma.Decimal(value) : zero();
}

/** Bruto en Bs = puntos vendidos / puntos por Bs; neto = bruto + ajustes − comisión. */
export function settlementAmounts(grossPoints: Prisma.Decimal, rate = commissionRate(), adjustments = zero()) {
  const gross = grossPoints.div(POINTS_PER_BOB).toDecimalPlaces(2);
  const commission = gross.mul(rate).toDecimalPlaces(2);
  const net = Prisma.Decimal.max(zero(), gross.plus(adjustments).minus(commission));
  return { gross, commission, net, adjustments, rate };
}

const listSelect = {
  id: true, code: true, status: true, period_start: true, period_end: true, sales_count: true, gross_points: true, gross_amount: true, adjustments_amount: true, adjustments_reason: true, adjusted_at: true, commission_rate: true, commission_amount: true, net_payable: true,
  requested_at: true, reviewed_at: true, review_reason: true, paid_at: true, recipient_name_snapshot: true, recipient_ci_snapshot: true, notes: true,
  events: { select: { id: true, name: true, end_at: true, status: true } }, businesses: { select: { id: true, name: true } },
  requester: { select: { first_name: true, last_name: true } }, reviewer: { select: { first_name: true, last_name: true } }, payer: { select: { first_name: true, last_name: true } }, adjuster: { select: { first_name: true, last_name: true } },
} satisfies Prisma.business_settlementsSelect;

/** La liquidación se pide con el evento terminado (o cancelado): así el resumen incluye todas las ventas. */
const isClosed = (event: { status: string; start_at: Date; end_at: Date }) => ['FINALIZADO', 'CANCELADO'].includes(effectiveEventStatus(event));

@Injectable()
export class SettlementsService {
  constructor(private readonly prisma: PrismaService) {}
  private actor(session: any) { return BigInt(session.user.id); }
  private isAdmin(session: any) { return session?.user?.globalRole === 'ADMIN'; }

  private async assertBusinessUser(session: any, eventId: bigint, businessId: bigint, tx: Tx | PrismaService = this.prisma) {
    const now = new Date();
    const role = await tx.event_assignments.findFirst({ where: { event_id: eventId, user_id: this.actor(session), role: 'BUSINESS_USER', status: 'ACTIVA', start_date: { lte: now }, OR: [{ end_date: null }, { end_date: { gt: now } }] }, select: { id: true } });
    const link = await tx.event_businesses.findFirst({ where: { event_id: eventId, business_id: businessId, businesses: { business_memberships: { some: { user_id: this.actor(session), role: 'BUSINESS_USER' } } } }, select: { id: true } });
    if (!role || !link) throw new ForbiddenException('No perteneces a este negocio del evento.');
    return role.id;
  }

  /** Ventas aún no liquidadas: desde el cierre del último periodo no rechazado hasta `until`. */
  private async pendingSales(tx: Tx | PrismaService, eventId: bigint, businessId: bigint, until: Date) {
    const last = await tx.business_settlements.findFirst({ where: { event_id: eventId, business_id: businessId, status: { not: 'REJECTED' } }, orderBy: { period_end: 'desc' }, select: { period_end: true } });
    const from = last?.period_end ?? null;
    const [row] = await tx.$queryRaw<{ count: number; total: Prisma.Decimal | null }[]>`
      SELECT COUNT(*)::int AS count, SUM(sale.total) AS total FROM sales sale JOIN stores store ON store.id = sale.store_id
      WHERE sale.event_id = ${eventId} AND store.business_id = ${businessId} AND sale.status = 'CONFIRMADA'
        AND sale.created_at <= ${until} ${from ? Prisma.sql`AND sale.created_at > ${from}` : Prisma.empty}`;
    return { from, count: row?.count ?? 0, points: new Prisma.Decimal(row?.total ?? 0) };
  }

  async businessView(session: any, eventId: bigint, businessId: bigint) {
    await this.assertBusinessUser(session, eventId, businessId);
    const now = new Date();
    const [event, pending, history, totals] = await Promise.all([
      this.prisma.events.findUniqueOrThrow({ where: { id: eventId }, select: { start_at: true, end_at: true, status: true } }),
      this.pendingSales(this.prisma, eventId, businessId, now),
      this.prisma.business_settlements.findMany({ where: { event_id: eventId, business_id: businessId }, orderBy: { id: 'desc' }, select: listSelect }),
      this.prisma.$queryRaw<{ total: Prisma.Decimal | null; count: number }[]>`SELECT SUM(sale.total) AS total, COUNT(*)::int AS count FROM sales sale JOIN stores store ON store.id = sale.store_id WHERE sale.event_id = ${eventId} AND store.business_id = ${businessId}`,
    ]);
    const amounts = settlementAmounts(pending.points);
    return serialize({
      eventFinished: isClosed(event), eventEndsAt: event.end_at,
      allTime: { points: (totals[0]?.total ?? zero()).toFixed(2), count: totals[0]?.count ?? 0 },
      preview: { periodStart: pending.from, salesCount: pending.count, grossPoints: pending.points.toFixed(2), grossAmount: amounts.gross.toFixed(2), commissionRate: amounts.rate.toFixed(4), commission: amounts.commission.toFixed(2), netPayable: amounts.net.toFixed(2), pointsPerBob: POINTS_PER_BOB },
      open: history.find(row => ['PENDING', 'APPROVED'].includes(row.status)) ?? null, history,
    });
  }

  async request(session: any, eventId: bigint, businessId: bigint, notes?: string) {
    const created = await this.prisma.$transaction(async tx => {
      const assignmentId = await this.assertBusinessUser(session, eventId, businessId, tx);
      // Serializa solicitudes del mismo negocio: dos clics simultáneos no generan dos liquidaciones.
      await tx.$queryRaw`SELECT id FROM event_businesses WHERE event_id = ${eventId} AND business_id = ${businessId} FOR UPDATE`;
      const event = await tx.events.findUniqueOrThrow({ where: { id: eventId }, select: { status: true, start_at: true, end_at: true } });
      if (!isClosed(event)) throw new ConflictException('La liquidación se solicita cuando el evento termina. Mientras tanto puedes revisar el resumen de ventas.');
      const open = await tx.business_settlements.findFirst({ where: { event_id: eventId, business_id: businessId, status: { in: ['PENDING', 'APPROVED'] } }, select: { code: true } });
      if (open) throw new ConflictException(`Ya tienes la liquidación ${open.code} en curso.`);
      const requester = await tx.users.findUniqueOrThrow({ where: { id: this.actor(session) }, select: { document_number: true, profile_photo_asset_id: true } });
      assertIdentityComplete(requester, { photo: true });
      const now = new Date();
      const pending = await this.pendingSales(tx, eventId, businessId, now);
      if (!pending.count) throw new ConflictException('No hay ventas nuevas para liquidar.');
      const amounts = settlementAmounts(pending.points);
      const [{ id }] = await tx.$queryRaw<{ id: bigint }[]>`SELECT nextval(pg_get_serial_sequence('business_settlements', 'id')) AS id`;
      const row = await tx.business_settlements.create({ data: { id, code: `LIQ-${id.toString().padStart(6, '0')}`, event_id: eventId, business_id: businessId, status: 'PENDING', period_start: pending.from, period_end: now, sales_count: pending.count, gross_points: pending.points, points_per_bob: POINTS_PER_BOB, gross_amount: amounts.gross, adjustments_amount: amounts.adjustments, commission_rate: amounts.rate, commission_amount: amounts.commission, net_payable: amounts.net, requested_by: this.actor(session), requested_at: now, notes: notes?.trim() || null } });
      await recordAudit(tx, { eventId, actorUserId: this.actor(session), actorAssignmentId: assignmentId, action: 'LIQUIDACION_SOLICITADA', entityType: 'SETTLEMENT', entityId: row.id, result: 'SUCCESS', metadata: { code: row.code, net: amounts.net.toFixed(2), sales: pending.count } });
      return row;
    });
    return serialize(created);
  }

  async adminList(session: any, filters: { eventId?: bigint; status?: string }) {
    if (!this.isAdmin(session)) throw new ForbiddenException('Solo administración gestiona liquidaciones.');
    if (filters.status && !['PENDING', 'APPROVED', 'PAID', 'REJECTED'].includes(filters.status)) throw new BadRequestException('Estado inválido.');
    return serialize(await this.prisma.business_settlements.findMany({ where: { ...(filters.eventId ? { event_id: filters.eventId } : {}), ...(filters.status ? { status: filters.status } : {}) }, orderBy: { id: 'desc' }, take: 200, select: listSelect }));
  }

  async review(session: any, settlementId: bigint, decision: 'APPROVE' | 'REJECT', reason?: string) {
    if (!this.isAdmin(session)) throw new ForbiddenException('Solo administración aprueba liquidaciones.');
    if (decision === 'REJECT' && (reason?.trim().length ?? 0) < 5) throw new BadRequestException('Indica el motivo del rechazo u observación.');
    return serialize(await this.prisma.$transaction(async tx => {
      const [row] = await tx.$queryRaw<{ id: bigint; status: string; event_id: bigint; code: string }[]>`SELECT id, status, event_id, code FROM business_settlements WHERE id = ${settlementId} FOR UPDATE`;
      if (!row) throw new NotFoundException('Liquidación no encontrada.');
      const target = decision === 'APPROVE' ? 'APPROVED' : 'REJECTED';
      if (row.status === target) return tx.business_settlements.findUniqueOrThrow({ where: { id: settlementId }, select: listSelect });
      if (row.status !== 'PENDING') throw new ConflictException('Solo se revisan liquidaciones pendientes.');
      await tx.business_settlements.update({ where: { id: settlementId }, data: { status: target, reviewed_by: this.actor(session), reviewed_at: new Date(), review_reason: reason?.trim() || null, updated_at: new Date() } });
      await recordAudit(tx, { eventId: row.event_id, actorUserId: this.actor(session), action: decision === 'APPROVE' ? 'LIQUIDACION_APROBADA' : 'LIQUIDACION_RECHAZADA', entityType: 'SETTLEMENT', entityId: settlementId, result: 'SUCCESS', reason: reason?.trim() || null, metadata: { code: row.code } });
      return tx.business_settlements.findUniqueOrThrow({ where: { id: settlementId }, select: listSelect });
    }));
  }

  /**
   * Ajuste autorizado antes de aprobar (p. ej. producto devuelto, venta duplicada reconocida o descuento pactado).
   * Reemplaza el ajuste anterior, exige motivo y recalcula el neto; el neto nunca puede quedar negativo.
   */
  async adjust(session: any, settlementId: bigint, amountInput: string, reason: string) {
    if (!this.isAdmin(session)) throw new ForbiddenException('Solo administración ajusta liquidaciones.');
    if (!/^-?\d{1,7}(\.\d{1,2})?$/.test(amountInput)) throw new BadRequestException('Ajuste inválido: usa un monto en Bs con hasta 2 decimales (negativo para descontar).');
    const clean = reason?.trim() ?? '';
    if (clean.length < 10) throw new BadRequestException('Explica el ajuste en al menos 10 caracteres.');
    return serialize(await this.prisma.$transaction(async tx => {
      const [row] = await tx.$queryRaw<{ id: bigint; status: string; event_id: bigint; code: string; gross_points: Prisma.Decimal; commission_rate: Prisma.Decimal; adjustments_amount: Prisma.Decimal; net_payable: Prisma.Decimal }[]>`SELECT id, status, event_id, code, gross_points, commission_rate, adjustments_amount, net_payable FROM business_settlements WHERE id = ${settlementId} FOR UPDATE`;
      if (!row) throw new NotFoundException('Liquidación no encontrada.');
      if (row.status !== 'PENDING') throw new ConflictException('Solo se ajustan liquidaciones pendientes de aprobación.');
      const adjustments = new Prisma.Decimal(amountInput);
      const gross = new Prisma.Decimal(row.gross_points).div(POINTS_PER_BOB).toDecimalPlaces(2);
      const commission = gross.mul(row.commission_rate).toDecimalPlaces(2);
      const net = gross.plus(adjustments).minus(commission);
      if (net.lt(0)) throw new BadRequestException(`El ajuste dejaría el neto en negativo (bruto ${gross.toFixed(2)} − comisión ${commission.toFixed(2)}).`);
      await tx.business_settlements.update({ where: { id: settlementId }, data: { adjustments_amount: adjustments, adjustments_reason: clean, adjusted_by: this.actor(session), adjusted_at: new Date(), commission_amount: commission, net_payable: net, updated_at: new Date() } });
      await recordAudit(tx, { eventId: row.event_id, actorUserId: this.actor(session), action: 'LIQUIDACION_AJUSTADA', entityType: 'SETTLEMENT', entityId: settlementId, result: 'SUCCESS', reason: clean, metadata: { code: row.code, adjustmentsFrom: new Prisma.Decimal(row.adjustments_amount).toFixed(2), adjustmentsTo: adjustments.toFixed(2), netFrom: new Prisma.Decimal(row.net_payable).toFixed(2), netTo: net.toFixed(2) } });
      return tx.business_settlements.findUniqueOrThrow({ where: { id: settlementId }, select: listSelect });
    }));
  }

  /** Admin, o un operador de devoluciones con permiso explícito `can_pay_settlements` en ese evento. */
  private async payerAssignment(session: any, eventId: bigint, tx: Tx | PrismaService = this.prisma) {
    if (this.isAdmin(session)) return null;
    const now = new Date();
    const assignment = await tx.event_assignments.findFirst({ where: { user_id: this.actor(session), event_id: eventId, role: 'REFUND_OPERATOR', can_pay_settlements: true, status: 'ACTIVA', start_date: { lte: now }, OR: [{ end_date: null }, { end_date: { gt: now } }] }, select: { id: true } });
    if (!assignment) throw new ForbiddenException('No estás autorizado para entregar liquidaciones en este evento.');
    return assignment.id;
  }

  /** Liquidaciones aprobadas que la sesión puede entregar, con los representantes elegibles para la verificación manual. */
  async payable(session: any) {
    const events = this.isAdmin(session) ? undefined : (await this.prisma.event_assignments.findMany({ where: { user_id: this.actor(session), role: 'REFUND_OPERATOR', can_pay_settlements: true, status: 'ACTIVA' }, select: { event_id: true } })).map(a => a.event_id);
    if (events && !events.length) return [];
    const rows = await this.prisma.business_settlements.findMany({ where: { status: 'APPROVED', ...(events ? { event_id: { in: events } } : {}) }, orderBy: { reviewed_at: 'asc' }, select: { ...listSelect, businesses: { select: { id: true, name: true, business_memberships: { where: { role: 'BUSINESS_USER', users: { status: 'ACTIVE' } }, select: { users: { select: { id: true, first_name: true, last_name: true, document_number: true, media_assets_users_profile_photo_asset_idTomedia_assets: { select: { url: true } } } } } } } } } });
    // El CI completo solo lo ve quien entrega el dinero, para cotejarlo con el documento físico.
    return serialize(rows.map(row => ({ ...row, businesses: { id: row.businesses.id, name: row.businesses.name }, representatives: row.businesses.business_memberships.map(m => ({ id: m.users.id, name: `${m.users.first_name} ${m.users.last_name}`, documentNumber: m.users.document_number, photoUrl: m.users.media_assets_users_profile_photo_asset_idTomedia_assets?.url ?? null, ready: !!m.users.document_number && !!m.users.media_assets_users_profile_photo_asset_idTomedia_assets })) })));
  }

  async pay(session: any, settlementId: bigint, input: { recipientUserId: bigint; identityVerified: boolean; notes?: string }) {
    if (!input.identityVerified) throw new BadRequestException('Confirma que verificaste en persona la identidad del representante.');
    return serialize(await this.prisma.$transaction(async tx => {
      const [row] = await tx.$queryRaw<{ id: bigint; status: string; event_id: bigint; business_id: bigint; code: string; net_payable: Prisma.Decimal }[]>`SELECT id, status, event_id, business_id, code, net_payable FROM business_settlements WHERE id = ${settlementId} FOR UPDATE`;
      if (!row) throw new NotFoundException('Liquidación no encontrada.');
      if (row.status === 'PAID') throw new ConflictException(`La liquidación ${row.code} ya fue pagada. Nunca se paga dos veces.`);
      if (row.status !== 'APPROVED') throw new ConflictException('Solo se entregan liquidaciones aprobadas.');
      const assignmentId = await this.payerAssignment(session, row.event_id, tx);
      const recipient = await tx.users.findFirst({ where: { id: input.recipientUserId, status: 'ACTIVE', business_memberships: { some: { business_id: row.business_id, role: 'BUSINESS_USER' } } }, select: { id: true, first_name: true, last_name: true, document_number: true, profile_photo_asset_id: true } });
      if (!recipient) throw new BadRequestException('El receptor debe ser un representante activo de este negocio.');
      if (recipient.id === this.actor(session)) throw new BadRequestException('Quien entrega el dinero no puede ser el mismo representante que lo recibe.');
      assertIdentityComplete(recipient, { photo: true, subject: 'holder' });
      const cashSessionId = assignmentId ? await openCashSession(tx, row.event_id, this.actor(session), 'REFUND_OPERATOR') : null;
      await tx.business_settlements.update({ where: { id: settlementId }, data: { status: 'PAID', paid_by: this.actor(session), paid_at: new Date(), recipient_user_id: recipient.id, recipient_name_snapshot: `${recipient.first_name} ${recipient.last_name}`, recipient_ci_snapshot: recipient.document_number, cash_session_id: cashSessionId, notes: input.notes?.trim() || undefined, updated_at: new Date() } });
      await recordAudit(tx, { eventId: row.event_id, actorUserId: this.actor(session), actorAssignmentId: assignmentId, action: 'LIQUIDACION_PAGADA', entityType: 'SETTLEMENT', entityId: settlementId, result: 'SUCCESS', metadata: { code: row.code, amount: row.net_payable.toFixed(2), recipientUserId: recipient.id.toString(), recipientCi: maskDocument(recipient.document_number), cashSessionId: cashSessionId?.toString() ?? null } });
      return tx.business_settlements.findUniqueOrThrow({ where: { id: settlementId }, select: listSelect });
    }));
  }

  /** Comprobante operativo (no fiscal). Lo descargan administración, quien pagó y los representantes del negocio. */
  async receipt(session: any, settlementId: bigint) {
    const row = await this.prisma.business_settlements.findUnique({ where: { id: settlementId }, select: { ...listSelect, paid_by: true, business_id: true, event_id: true } });
    if (!row) throw new NotFoundException('Liquidación no encontrada.');
    const member = await this.prisma.business_memberships.findFirst({ where: { business_id: row.business_id, user_id: this.actor(session), role: 'BUSINESS_USER' }, select: { id: true } });
    if (!this.isAdmin(session) && row.paid_by !== this.actor(session) && !member) throw new ForbiddenException('No tienes acceso a este comprobante.');
    if (row.status !== 'PAID') throw new ConflictException('El comprobante se genera cuando la liquidación está pagada.');
    return { code: row.code, pdf: await renderSettlementPdf(row) };
  }

  async setPayPermission(session: any, eventId: bigint, assignmentId: bigint, allowed: boolean) {
    if (!this.isAdmin(session)) throw new ForbiddenException('Solo administración autoriza pagos a negocios.');
    return this.prisma.$transaction(async tx => {
      const assignment = await tx.event_assignments.findFirst({ where: { id: assignmentId, event_id: eventId, role: 'REFUND_OPERATOR', status: 'ACTIVA' }, select: { id: true, user_id: true } });
      if (!assignment) throw new NotFoundException('Solo un operador de devoluciones activo puede pagar liquidaciones.');
      await tx.event_assignments.update({ where: { id: assignmentId }, data: { can_pay_settlements: allowed } });
      await recordAudit(tx, { eventId, actorUserId: this.actor(session), action: allowed ? 'PAGADOR_AUTORIZADO' : 'PAGADOR_REVOCADO', entityType: 'EVENT_ASSIGNMENT', entityId: assignmentId, result: 'SUCCESS', metadata: { userId: assignment.user_id.toString() } });
      return { id: assignmentId.toString(), canPaySettlements: allowed };
    });
  }
}

type ReceiptRow = Prisma.business_settlementsGetPayload<{ select: typeof listSelect }>;

export async function renderSettlementPdf(row: ReceiptRow) {
  const pdf = await PDFDocument.create();
  const page = pdf.addPage([595, 842]);
  const bold = await pdf.embedFont(StandardFonts.HelveticaBold);
  const regular = await pdf.embedFont(StandardFonts.Helvetica);
  const ink = rgb(0.08, 0.09, 0.15), muted = rgb(0.42, 0.44, 0.53), violet = rgb(0.486, 0.361, 0.988);
  const date = (value: Date | null) => value ? new Intl.DateTimeFormat('es-BO', { dateStyle: 'long', timeStyle: 'short', timeZone: 'America/La_Paz' }).format(value) : '—';
  const bob = (value: Prisma.Decimal) => `Bs ${Number(value).toLocaleString('es-BO', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
  // Las fuentes estándar de PDF usan WinAnsi: se normalizan caracteres fuera de ese juego.
  const clean = (value: string) => value.normalize('NFC').replace(/[^\x20-\x7E\u00A0-\u00FF]/g, '?');
  page.drawRectangle({ x: 0, y: 742, width: 595, height: 100, color: rgb(0.03, 0.04, 0.07) });
  page.drawRectangle({ x: 40, y: 778, width: 30, height: 30, color: violet });
  page.drawText('Q', { x: 49, y: 786, size: 17, font: bold, color: rgb(1, 1, 1) });
  page.drawText('QPass', { x: 80, y: 786, size: 20, font: bold, color: rgb(1, 1, 1) });
  page.drawText('COMPROBANTE DE LIQUIDACION', { x: 300, y: 795, size: 11, font: bold, color: rgb(0.8, 0.82, 0.9) });
  page.drawText(clean(row.code), { x: 300, y: 776, size: 18, font: bold, color: rgb(1, 1, 1) });
  page.drawText('Comprobante operativo del sistema. No constituye factura fiscal.', { x: 40, y: 712, size: 9, font: regular, color: muted });
  const lines: [string, string][] = [
    ['Evento', row.events.name], ['Negocio', row.businesses.name],
    ['Periodo de ventas', `${row.period_start ? date(row.period_start) : 'Inicio del evento'} - ${date(row.period_end)}`],
    ['Ventas incluidas', String(row.sales_count)], ['Puntos vendidos', `${Number(row.gross_points).toLocaleString('es-BO')} pts`],
    ['Monto bruto', bob(row.gross_amount)], ['Ajustes', `${bob(row.adjustments_amount)}${row.adjustments_reason ? ` - ${row.adjustments_reason}` : ''}`],
    ['Comision QPass', `${bob(row.commission_amount)} (${(Number(row.commission_rate) * 100).toFixed(2)} %)`],
    ['Aprobada por', row.reviewer ? `${row.reviewer.first_name} ${row.reviewer.last_name}` : '—'], ['Fecha de aprobacion', date(row.reviewed_at)],
    ['Entregado por', row.payer ? `${row.payer.first_name} ${row.payer.last_name}` : '—'], ['Fecha de pago', date(row.paid_at)],
    ['Representante del negocio', row.recipient_name_snapshot || '—'], ['CI del representante', maskDocument(row.recipient_ci_snapshot) || '—'],
  ];
  let y = 670;
  for (const [label, value] of lines) {
    page.drawText(clean(label.toUpperCase()), { x: 40, y, size: 8, font: bold, color: muted });
    page.drawText(clean(value).slice(0, 80), { x: 220, y, size: 11, font: regular, color: ink });
    page.drawLine({ start: { x: 40, y: y - 9 }, end: { x: 555, y: y - 9 }, thickness: 0.4, color: rgb(0.88, 0.89, 0.93) });
    y -= 30;
  }
  page.drawRectangle({ x: 40, y: y - 46, width: 515, height: 56, color: rgb(0.95, 0.94, 1) });
  page.drawText('MONTO NETO ENTREGADO', { x: 58, y: y - 14, size: 9, font: bold, color: violet });
  page.drawText(bob(row.net_payable), { x: 58, y: y - 36, size: 22, font: bold, color: ink });
  const signY = y - 150;
  for (const [x, label] of [[40, 'Firma de quien entrega'], [320, 'Firma del representante']] as const) {
    page.drawLine({ start: { x, y: signY }, end: { x: x + 235, y: signY }, thickness: 0.8, color: ink });
    page.drawText(label, { x, y: signY - 14, size: 9, font: regular, color: muted });
  }
  page.drawText(clean(`Emitido el ${date(new Date())} - ${row.code}`), { x: 40, y: 40, size: 8, font: regular, color: muted });
  return Buffer.from(await pdf.save());
}
