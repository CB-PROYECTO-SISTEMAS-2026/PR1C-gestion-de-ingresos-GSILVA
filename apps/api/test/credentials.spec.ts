import { createHash } from 'node:crypto';
import { PDFDocument } from 'pdf-lib';
import { CredentialsService } from '../src/credentials/credentials.service';

const admin = { user: { id: '1', globalRole: 'ADMIN' } };
const supervisor = { user: { id: '5', globalRole: 'USER' } };
/** Evento en curso con un supervisor de manillas (AMBOS) dentro de su horario automático. */
const liveDb = (assignments: object[] = [{ id: 7n, role: 'SUPERVISOR', scope: 'AMBOS', active_from: null, active_until: null, event_assignment_days: [] }]) => {
  const start = new Date(Date.now() - 3_600_000), end = new Date(Date.now() + 5 * 3_600_000);
  return {
    events: { findUnique: jest.fn().mockResolvedValue({ id: 3n, status: 'ACTIVO', start_at: start, end_at: end, event_days: [{ id: 1n, name: 'Día 1', day_date: new Date(), start_at: start, end_at: end, status: 'ACTIVO' }] }) },
    event_assignments: { findMany: jest.fn().mockResolvedValue(assignments) },
  };
};

describe('credenciales de acceso', () => {
  const oldSecret = process.env.AUTH_SECRET;
  beforeAll(() => { process.env.AUTH_SECRET = 'clave-de-prueba-de-credenciales'; });
  afterAll(() => { if (oldSecret === undefined) delete process.env.AUTH_SECRET; else process.env.AUTH_SECRET = oldSecret; });

  it('QA-03: 501 entradas producen lotes parciales de 500 y 1 sin duplicar códigos ni tokens', async () => {
    const rows: any[] = [];
    const batches: any[] = [];
    const tx: any = {
      $queryRaw: jest.fn(),
      events: { findUnique: jest.fn().mockResolvedValue({ id: 3n, access_mode: 'PHYSICAL_WRISTBAND' }) },
      tickets: { count: jest.fn().mockResolvedValue(501) },
      access_credentials: {
        count: jest.fn(async () => rows.length),
        createMany: jest.fn(async ({ data }) => { rows.push(...data); return { count: data.length }; }),
      },
      qr_batches: { create: jest.fn(async ({ data }) => { const batch = { ...data, id: BigInt(batches.length + 1) }; batches.push(batch); return batch; }) },
    };
    const service = new CredentialsService({ $transaction: (action: (value: any) => Promise<unknown>) => action(tx) } as any);
    expect((await service.createBatch(admin, 3n, 500, 0, 25)).quantity).toBe(500);
    expect((await service.createBatch(admin, 3n, 1, 0, 25)).quantity).toBe(1);
    expect(rows).toHaveLength(501);
    expect(batches).toHaveLength(2);
    expect(new Set(rows.map(row => row.public_code)).size).toBe(501);
    expect(new Set(rows.map(row => row.token_hash)).size).toBe(501);
    expect(rows.every(row => row.ticket_id === undefined)).toBe(true);
    await expect(service.createBatch(admin, 3n, 1, 0, 25)).rejects.toThrow('Solo quedan 0');
  });

  it('emite token virtual opaco, guarda hash y cifrado, y solo lo revela al beneficiario', async () => {
    let stored: any[] = [];
    const tx: any = { access_credentials: {
      findFirst: jest.fn().mockResolvedValue(null),
      createMany: jest.fn(async ({ data }) => { stored = data; return { count: data.length }; }),
    } };
    const prisma: any = {
      tickets: { findFirst: jest.fn(async ({ where }) => where.beneficiary_user_id === 5n ? { id: 8n, event_id: 3n } : null) },
      access_credentials: { findFirst: jest.fn(async () => ({ public_code: stored[0].public_code, token_ciphertext: stored[0].token_ciphertext })) },
    };
    const service = new CredentialsService(prisma);
    await service.issueVirtualForTickets(tx, [8n, 9n], 3n);
    expect(tx.access_credentials.createMany).toHaveBeenCalledTimes(1);
    expect(stored).toHaveLength(2);
    expect(new Set(stored.map(item => item.token_hash)).size).toBe(2);
    const pass = await service.virtualFor(8n, 5n);
    expect(prisma.tickets.findFirst).toHaveBeenCalledWith(expect.objectContaining({ where: expect.objectContaining({ access_mode: 'VIRTUAL' }) }));
    expect(pass.token).toMatch(/^[A-Za-z0-9_-]{40,60}$/);
    expect(createHash('sha256').update(pass.token).digest('hex')).toBe(stored[0].token_hash);
    expect(stored[0].token_ciphertext).not.toContain(pass.token);
    await expect(service.virtualFor(8n, 6n)).rejects.toThrow('no disponible');

    const pdfService = new CredentialsService({ qr_batches: { findFirst: jest.fn().mockResolvedValue({ size_mm: '25', events: { name: 'Neon Pulse' }, access_credentials: [{ public_code: 'E3-00001', token_ciphertext: stored[0].token_ciphertext }] }) } } as any);
    const pdf = await pdfService.batchPdf(admin, 3n, 1n);
    expect(pdf.subarray(0, 4).toString()).toBe('%PDF');
    expect((await PDFDocument.load(pdf)).getPageCount()).toBe(1);
  }, 20_000);

  it('rechaza QR de otro evento y repone en una transacción invalidando el anterior', async () => {
    const old = { id: 11n, status: 'ACTIVO', public_code: 'E3-00001' };
    const fresh = { id: 12n, event_id: 3n, type: 'PHYSICAL', status: 'DISPONIBLE', ticket_id: null, public_code: 'E3-00002' };
    const tx: any = {
      $queryRaw: jest.fn(),
      tickets: { findFirst: jest.fn().mockResolvedValue({ id: 9n, beneficiary_user_id: 5n }) },
      access_credentials: {
        findUnique: jest.fn().mockResolvedValue({ ...fresh, event_id: 4n }),
        findFirst: jest.fn().mockResolvedValue(old),
        update: jest.fn(async ({ where, data }) => ({ ...fresh, id: where.id, ...data })),
      },
      credential_assignments: { create: jest.fn() },
      audit_logs: { create: jest.fn() },
    };
    const prisma: any = { ...liveDb(), $transaction: (action: (value: any) => Promise<unknown>) => action(tx) };
    const service = new CredentialsService(prisma);
    await expect(service.assign(supervisor, 3n, 9n, 'a'.repeat(43), 'Extraviada')).rejects.toThrow('no está disponible');
    expect(tx.access_credentials.update).not.toHaveBeenCalled();
    tx.access_credentials.findUnique.mockResolvedValue(fresh);
    const result = await service.assign(supervisor, 3n, 9n, 'a'.repeat(43), 'Extraviada');
    expect(result.replaced).toBe(true);
    expect(tx.access_credentials.update).toHaveBeenNthCalledWith(1, { where: { id: 11n }, data: { status: 'INVALIDADO' } });
    expect(tx.access_credentials.update).toHaveBeenNthCalledWith(2, { where: { id: 12n }, data: { ticket_id: 9n, status: 'ACTIVO' } });
    expect(tx.credential_assignments.create).toHaveBeenCalledWith({ data: expect.objectContaining({ previous_credential_id: 11n, credential_id: 12n }) });
    const actions = tx.audit_logs.create.mock.calls.map(([call]: any) => call.data.action_type);
    expect(actions).toEqual(['QR_INVALIDADO', 'QR_REASIGNADO']);
  });

  it('genera entradas confirmadas más reserva sin crear tickets ni consumir aforo', async () => {
    const created: any[] = [];
    const tx: any = {
      $queryRaw: jest.fn(),
      events: { findUnique: jest.fn().mockResolvedValue({ id: 3n, access_mode: 'PHYSICAL_WRISTBAND' }) },
      tickets: { count: jest.fn().mockResolvedValue(2) },
      access_credentials: { count: jest.fn().mockResolvedValue(0), createMany: jest.fn(async ({ data }) => { created.push(...data); return { count: data.length }; }) },
      qr_batches: { create: jest.fn().mockResolvedValue({ id: 4n }) },
    };
    const service = new CredentialsService({ $transaction: (action: (value: any) => Promise<unknown>) => action(tx) } as any);
    const batch = await service.createBatch(admin, 3n, 3, 1, 25);
    expect(batch.quantity).toBe(3);
    expect(created).toHaveLength(3);
    expect(new Set(created.map((item) => item.token_hash)).size).toBe(3);
    expect(created.every((item) => item.ticket_id === undefined && item.status === 'DISPONIBLE')).toBe(true);
    expect(tx.qr_batches.create).toHaveBeenCalledWith({ data: expect.objectContaining({ reserve_quantity: 1, quantity: 3 }) });
    expect(tx.tickets.count).toHaveBeenCalledWith({ where: expect.objectContaining({ access_mode: 'PHYSICAL' }) });
  });

  it('permite buscar al supervisor con especialidad AMBOS y filtra entradas físicas aprobadas', async () => {
    const prisma: any = { tickets: { findMany: jest.fn().mockResolvedValue([]) }, ...liveDb() };
    const service = new CredentialsService(prisma);
    await service.candidates(supervisor, 3n, 'Ana');
    expect(prisma.event_assignments.findMany).toHaveBeenCalledWith(expect.objectContaining({
      where: expect.objectContaining({ user_id: 5n, event_id: 3n, role: { in: ['SUPERVISOR'] }, scope: { in: ['MANILLAS', 'AMBOS'] } }),
    }));
    expect(prisma.tickets.findMany).toHaveBeenCalledWith(expect.objectContaining({
      where: expect.objectContaining({ event_id: 3n, access_mode: 'PHYSICAL', orders: { status: 'APROBADA' } }),
    }));
  });

  it('rechaza al supervisor sin asignación de manillas vigente en ese evento', async () => {
    const prisma: any = { tickets: { findMany: jest.fn() }, ...liveDb([]) };
    await expect(new CredentialsService(prisma).candidates(supervisor, 4n, 'Ana')).rejects.toThrow('supervisor de manillas');
    expect(prisma.tickets.findMany).not.toHaveBeenCalled();
  });

  it('administración supervisa pero no entrega manillas, y fuera de horario el supervisor tampoco', async () => {
    const prisma: any = { tickets: { findMany: jest.fn() }, ...liveDb([]) };
    await expect(new CredentialsService(prisma).candidates(admin, 3n, 'Ana')).rejects.toThrow('supervisor de manillas');
    const later = { id: 7n, role: 'SUPERVISOR', scope: 'MANILLAS', active_from: new Date(Date.now() + 86_400_000), active_until: new Date(Date.now() + 2 * 86_400_000), event_assignment_days: [] };
    await expect(new CredentialsService({ tickets: { findMany: jest.fn() }, ...liveDb([later]) } as any).candidates(supervisor, 3n, 'Ana')).rejects.toMatchObject({ response: { code: 'FUERA_DE_HORARIO' } });
    expect(prisma.tickets.findMany).not.toHaveBeenCalled();
  });

  it('permite imprimir manillas de entradas físicas anteriores aunque el evento ahora sea virtual', async () => {
    const tx: any = {
      $queryRaw: jest.fn(),
      events: { findUnique: jest.fn().mockResolvedValue({ id: 3n, access_mode: 'VIRTUAL_QR' }) },
      tickets: { count: jest.fn().mockResolvedValue(1) },
      access_credentials: { count: jest.fn().mockResolvedValue(0), createMany: jest.fn() },
      qr_batches: { create: jest.fn().mockResolvedValue({ id: 4n }) },
    };
    const service = new CredentialsService({ $transaction: (action: (value: any) => Promise<unknown>) => action(tx) } as any);
    await expect(service.createBatch(admin, 3n, 1, 0, 25)).resolves.toMatchObject({ quantity: 1 });
    tx.tickets.count.mockResolvedValue(0);
    await expect(service.createBatch(admin, 3n, 1, 1, 25)).rejects.toThrow('no tiene entradas físicas confirmadas');
  });
});
