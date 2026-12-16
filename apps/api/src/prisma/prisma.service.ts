import { Injectable, OnModuleDestroy, OnModuleInit } from '@nestjs/common';
import { PrismaClient } from '@prisma/client';

/**
 * Las transacciones interactivas esperan hasta 10 s por una conexión libre (el valor por defecto de Prisma, 2 s,
 * provocaba P2028 bajo carga en Railway) y se abortan a los 20 s para no retener bloqueos de fila.
 */
@Injectable()
export class PrismaService extends PrismaClient implements OnModuleInit, OnModuleDestroy {
  constructor() { super({ transactionOptions: { maxWait: 10_000, timeout: 20_000 } }); }
  async onModuleInit() { await this.$connect(); }
  async onModuleDestroy() { await this.$disconnect(); }
}
