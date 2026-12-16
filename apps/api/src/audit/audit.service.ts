import { Injectable } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { PrismaService } from '../prisma/prisma.service';
import { serialize } from '../common/serialize';

export type AuditEntry = {
  eventId: bigint | null;
  actorUserId: bigint;
  actorAssignmentId?: bigint | null;
  action: string;
  entityType: string;
  entityId?: bigint | null;
  result: 'SUCCESS' | 'DENIED';
  reason?: string | null;
  metadata?: Prisma.InputJsonValue;
};

/** Escritura única sobre `audit_logs`; recibe la transacción del llamador para que el registro sea atómico con la operación. */
export function recordAudit(tx: Prisma.TransactionClient, entry: AuditEntry) {
  return tx.audit_logs.create({ data: {
    event_id: entry.eventId, actor_user_id: entry.actorUserId, actor_assignment_id: entry.actorAssignmentId ?? null,
    action_type: entry.action, entity_type: entry.entityType, entity_id: entry.entityId ?? null,
    result: entry.result, reason: entry.reason ?? null, metadata: entry.metadata,
  } });
}

export type AuditQuery = { action?: string; result?: string; before?: bigint; limit: number };

@Injectable()
export class AuditService {
  constructor(private readonly prisma: PrismaService) {}

  async listForEvent(eventId: bigint | undefined, query: AuditQuery) {
    const rows = await this.prisma.audit_logs.findMany({
      where: {
        ...(eventId ? { event_id: eventId } : {}),
        ...(query.action ? { action_type: query.action } : {}),
        ...(query.result ? { result: query.result } : {}),
        ...(query.before ? { id: { lt: query.before } } : {}),
      },
      select: {
        id: true, action_type: true, entity_type: true, entity_id: true, result: true, reason: true, metadata: true, created_at: true,
        users: { select: { id: true, first_name: true, last_name: true } },
        event_assignments: { select: { role: true, scope: true } },
        events: { select: { id: true, name: true } },
      },
      orderBy: { id: 'desc' },
      take: query.limit + 1,
    });
    const page = rows.slice(0, query.limit);
    const actions = await this.prisma.audit_logs.groupBy({ by: ['action_type'], where: eventId ? { event_id: eventId } : {}, _count: { _all: true }, orderBy: { action_type: 'asc' } });
    return serialize({
      items: page,
      nextCursor: rows.length > query.limit ? page[page.length - 1].id : null,
      actions: actions.map(row => ({ action: row.action_type, count: row._count._all })),
    });
  }
}
