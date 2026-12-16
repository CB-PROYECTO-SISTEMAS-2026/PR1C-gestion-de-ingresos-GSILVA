import { Injectable, Logger, OnModuleDestroy, OnModuleInit } from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';
import { recordAudit } from '../audit/audit.service';

const TICK_MS = 60_000;

/**
 * Persiste el ciclo de vida por fecha: PROGRAMADO → ACTIVO al empezar y PROGRAMADO/ACTIVO → FINALIZADO al terminar.
 * Nunca toca eventos CANCELADOS ni reabre uno FINALIZADO. Cada cambio es condicional (`status` anterior en el WHERE),
 * así dos instancias de la API no registran la misma transición dos veces. Las reglas de negocio no dependen de este
 * job: usan `effectiveEventStatus`, que da el mismo resultado aunque el job todavía no haya corrido.
 */
@Injectable()
export class EventLifecycleService implements OnModuleInit, OnModuleDestroy {
  private readonly logger = new Logger(EventLifecycleService.name);
  private timer?: NodeJS.Timeout;
  private first?: NodeJS.Timeout;
  private running = false;
  constructor(private readonly prisma: PrismaService) {}

  onModuleInit() {
    if (process.env.DISABLE_BACKGROUND_JOBS === 'true') return;
    this.first = setTimeout(() => void this.tick(), 5_000);
    this.timer = setInterval(() => void this.tick(), TICK_MS);
  }
  onModuleDestroy() { clearInterval(this.timer); clearTimeout(this.first); }

  async tick() {
    if (this.running) return;
    this.running = true;
    try { await this.sync(); }
    catch (error) { this.logger.warn(`Sincronización de estados con error temporal: ${error instanceof Error ? error.message : 'desconocido'}`); }
    finally { this.running = false; }
  }

  async sync(now = new Date()) {
    const [started, finished] = await Promise.all([
      this.prisma.events.findMany({ where: { status: 'PROGRAMADO', start_at: { lte: now }, end_at: { gt: now } }, select: { id: true, status: true } }),
      this.prisma.events.findMany({ where: { status: { in: ['PROGRAMADO', 'ACTIVO'] }, end_at: { lte: now } }, select: { id: true, status: true } }),
    ]);
    if (!started.length && !finished.length) return { started: 0, finished: 0 };
    const actor = (await this.prisma.users.findFirst({ where: { global_role: 'ADMIN', status: 'ACTIVE' }, orderBy: { id: 'asc' }, select: { id: true } }))?.id;
    let changed = { started: 0, finished: 0 };
    for (const [rows, to, key] of [[started, 'ACTIVO', 'started'], [finished, 'FINALIZADO', 'finished']] as const) {
      for (const event of rows) {
        await this.prisma.$transaction(async tx => {
          const updated = await tx.events.updateMany({ where: { id: event.id, status: event.status }, data: { status: to, updated_at: now } });
          if (!updated.count) return;
          changed = { ...changed, [key]: changed[key] + 1 };
          if (actor) await recordAudit(tx, { eventId: event.id, actorUserId: actor, action: 'EVENTO_ESTADO', entityType: 'EVENT', entityId: event.id, result: 'SUCCESS', reason: 'Cambio automático por fecha', metadata: { from: event.status, to, automated: true } });
        });
      }
    }
    return changed;
  }
}
