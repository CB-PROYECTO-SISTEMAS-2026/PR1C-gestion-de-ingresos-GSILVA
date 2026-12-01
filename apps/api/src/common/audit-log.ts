type AuditInput = { actorId: bigint; assignmentId?: bigint | null; eventId?: bigint | null; action: string; entity: string; entityId?: bigint | null; result: string; reason?: string | null; metadata?: Record<string, unknown> };

export async function recordAudit(tx: any, input: AuditInput) {
  await tx.audit_logs.create({ data: {
    actor_user_id: input.actorId, actor_assignment_id: input.assignmentId ?? null, event_id: input.eventId ?? null,
    action_type: input.action, entity_type: input.entity, entity_id: input.entityId ?? null,
    result: input.result, reason: input.reason ?? null, metadata: input.metadata,
  } });
}
