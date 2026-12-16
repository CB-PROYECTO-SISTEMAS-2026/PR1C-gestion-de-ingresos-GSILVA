import { BadRequestException, ConflictException, ForbiddenException, Injectable, NotFoundException } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { PrismaService } from '../prisma/prisma.service';
import { serialize } from '../common/serialize';
import { recordAudit } from '../audit/audit.service';
import { cashSummary, openCashSession } from './cash-session';

const money = /^\d{1,7}(\.\d{1,2})?$/;

@Injectable()
export class CashService {
  constructor(private readonly prisma: PrismaService) {}
  private actor(session: any) { return BigInt(session.user.id); }
  private assertAdmin(session: any) { if (session?.user?.globalRole !== 'ADMIN') throw new ForbiddenException('Solo administración revisa cierres de caja.'); }

  /**
   * Cajas de efectivo: recargadores y operadores de devoluciones del evento. El cierre NO depende del horario ni de que
   * la asignación siga activa: al terminar la ventana (o si administración finaliza la asignación) la persona siempre
   * puede declarar su caja abierta; nunca queda una caja sin salida.
   */
  private async cashier(session: any, eventId: bigint, tx: Prisma.TransactionClient | PrismaService = this.prisma) {
    const assignment = await tx.event_assignments.findFirst({ where: { user_id: this.actor(session), event_id: eventId, role: { in: ['RECARGADOR', 'REFUND_OPERATOR'] } }, orderBy: [{ status: 'asc' }, { id: 'desc' }], select: { id: true, role: true } });
    if (assignment) return assignment;
    const open = await tx.cash_sessions.findFirst({ where: { event_id: eventId, operator_user_id: this.actor(session), status: 'OPEN' }, select: { role: true } });
    if (!open) throw new ForbiddenException('Solo recargadores y operadores de devoluciones del evento manejan caja.');
    return { id: null, role: open.role };
  }

  /** Cajas abiertas de la persona en cualquier evento: la web avisa antes de cerrar sesión. */
  async openForOperator(session: any) {
    const rows = await this.prisma.cash_sessions.findMany({ where: { operator_user_id: this.actor(session), status: 'OPEN' }, orderBy: { opened_at: 'asc' }, select: { id: true, role: true, opened_at: true, events: { select: { id: true, name: true } } } });
    return serialize(await Promise.all(rows.map(async row => ({ ...row, summary: await cashSummary(this.prisma, row.id) }))));
  }

  async current(session: any, eventId: bigint) {
    await this.cashier(session, eventId);
    const sessions = await this.prisma.cash_sessions.findMany({ where: { event_id: eventId, operator_user_id: this.actor(session) }, orderBy: { id: 'desc' }, take: 10, select: { id: true, status: true, role: true, opened_at: true, closed_at: true, opening_float: true, expected_amount: true, declared_amount: true, difference: true, notes: true, review_notes: true, reviewed_at: true } });
    const open = sessions.find(s => s.status === 'OPEN');
    return serialize({ open: open ? { ...open, summary: await cashSummary(this.prisma, open.id) } : null, history: sessions.filter(s => s.status !== 'OPEN') });
  }

  /**
   * Fondo inicial del turno (cambio para recargas o efectivo para devoluciones). Si no hay caja abierta, la abre.
   * Solo se cambia mientras la caja está abierta y cada cambio queda auditado con el valor anterior.
   */
  async setFloat(session: any, eventId: bigint, amountInput: string) {
    if (!money.test(amountInput)) throw new BadRequestException('Indica el fondo inicial en Bs con hasta 2 decimales.');
    const amount = new Prisma.Decimal(amountInput);
    return serialize(await this.prisma.$transaction(async tx => {
      const assignment = await this.cashier(session, eventId, tx);
      if (!['RECARGADOR', 'REFUND_OPERATOR'].includes(assignment.role)) throw new ForbiddenException('Solo recargadores y operadores de devoluciones manejan caja.');
      const id = await openCashSession(tx, eventId, this.actor(session), assignment.role as 'RECARGADOR' | 'REFUND_OPERATOR');
      const [before] = await tx.$queryRaw<{ opening_float: Prisma.Decimal }[]>`SELECT opening_float FROM cash_sessions WHERE id = ${id}`;
      await tx.cash_sessions.update({ where: { id }, data: { opening_float: amount, updated_at: new Date() } });
      await recordAudit(tx, { eventId, actorUserId: this.actor(session), actorAssignmentId: assignment.id, action: 'CAJA_FONDO_INICIAL', entityType: 'CASH_SESSION', entityId: id, result: 'SUCCESS', metadata: { from: new Prisma.Decimal(before?.opening_float ?? 0).toFixed(2), to: amount.toFixed(2) } });
      return { id, openingFloat: amount.toFixed(2), summary: await cashSummary(tx, id) };
    }));
  }

  /** Declaración de cierre: congela el esperado, guarda lo contado y la diferencia. La caja no admite más operaciones. */
  async close(session: any, eventId: bigint, declaredInput: string, notes?: string) {
    if (!money.test(declaredInput)) throw new BadRequestException('Indica el efectivo contado con hasta 2 decimales.');
    const declared = new Prisma.Decimal(declaredInput);
    return serialize(await this.prisma.$transaction(async tx => {
      const assignment = await this.cashier(session, eventId, tx);
      const [open] = await tx.$queryRaw<{ id: bigint }[]>`SELECT id FROM cash_sessions WHERE event_id = ${eventId} AND operator_user_id = ${this.actor(session)} AND status = 'OPEN' FOR UPDATE`;
      if (!open) throw new ConflictException('No tienes una caja abierta en este evento. Se abre sola con tu primera operación en efectivo.');
      const summary = await cashSummary(tx, open.id);
      const expected = new Prisma.Decimal(summary.expected);
      const difference = declared.minus(expected);
      if (!difference.isZero() && !notes?.trim()) throw new BadRequestException('Hay diferencia entre lo esperado y lo contado: explica el motivo en las notas.');
      const closed = await tx.cash_sessions.update({ where: { id: open.id }, data: { status: 'SUBMITTED', closed_at: new Date(), expected_amount: expected, declared_amount: declared, difference, notes: notes?.trim() || null, updated_at: new Date() } });
      await recordAudit(tx, { eventId, actorUserId: this.actor(session), actorAssignmentId: assignment.id, action: 'CAJA_CERRADA', entityType: 'CASH_SESSION', entityId: open.id, result: 'SUCCESS', reason: notes?.trim() || null, metadata: { expected: expected.toFixed(2), declared: declared.toFixed(2), difference: difference.toFixed(2) } });
      return { ...closed, summary };
    }));
  }

  async list(session: any, filters: { eventId?: bigint; status?: string }) {
    this.assertAdmin(session);
    if (filters.status && !['OPEN', 'SUBMITTED', 'REVIEWED', 'CLOSED'].includes(filters.status)) throw new BadRequestException('Estado inválido.');
    const rows = await this.prisma.cash_sessions.findMany({ where: { ...(filters.eventId ? { event_id: filters.eventId } : {}), ...(filters.status ? { status: filters.status } : {}) }, orderBy: [{ status: 'asc' }, { id: 'desc' }], take: 200, select: { id: true, status: true, role: true, opened_at: true, closed_at: true, opening_float: true, expected_amount: true, declared_amount: true, difference: true, notes: true, review_notes: true, reviewed_at: true, events: { select: { id: true, name: true } }, operator: { select: { id: true, first_name: true, last_name: true } }, reviewer: { select: { first_name: true, last_name: true } } } });
    // Las cajas abiertas muestran su esperado en vivo; las cerradas, el valor congelado al declararlas.
    return serialize(await Promise.all(rows.map(async row => row.status === 'OPEN' ? { ...row, live: await cashSummary(this.prisma, row.id) } : row)));
  }

  async review(session: any, sessionId: bigint, decision: 'CLOSE' | 'OBSERVE', notes?: string) {
    this.assertAdmin(session);
    if (decision === 'OBSERVE' && !notes?.trim()) throw new BadRequestException('Indica la observación.');
    return serialize(await this.prisma.$transaction(async tx => {
      const [row] = await tx.$queryRaw<{ id: bigint; status: string; event_id: bigint }[]>`SELECT id, status, event_id FROM cash_sessions WHERE id = ${sessionId} FOR UPDATE`;
      if (!row) throw new NotFoundException('Caja no encontrada.');
      if (!['SUBMITTED', 'REVIEWED'].includes(row.status)) throw new ConflictException(row.status === 'OPEN' ? 'La caja sigue abierta: el operador debe declarar el cierre.' : 'Esta caja ya está cerrada.');
      const status = decision === 'CLOSE' ? 'CLOSED' : 'REVIEWED';
      const updated = await tx.cash_sessions.update({ where: { id: sessionId }, data: { status, reviewed_by: this.actor(session), reviewed_at: new Date(), review_notes: notes?.trim() || null, updated_at: new Date() } });
      await recordAudit(tx, { eventId: row.event_id, actorUserId: this.actor(session), action: decision === 'CLOSE' ? 'CAJA_APROBADA' : 'CAJA_OBSERVADA', entityType: 'CASH_SESSION', entityId: sessionId, result: 'SUCCESS', reason: notes?.trim() || null });
      return updated;
    }));
  }
}
