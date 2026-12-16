import { PrismaClient } from '@prisma/client';
import { createHash, randomUUID } from 'node:crypto';
import * as argon2 from 'argon2';
import { AuthService } from '../src/auth/auth.service';

const testUrl = process.env.S3_TEST_DATABASE_URL;
const disposable = !!testUrl && testUrl !== process.env.DATABASE_URL && !testUrl.includes('reseau.proxy.rlwy.net');
const integration = disposable ? describe : describe.skip;

integration('QA-05 PostgreSQL: un token se consume una sola vez', () => {
  let prisma: PrismaClient;
  let userId: bigint;
  const token = randomUUID();
  const dto = { token, password: 'NuevaClave123!', confirmPassword: 'NuevaClave123!' };

  beforeAll(async () => {
    prisma = new PrismaClient({ datasources: { db: { url: testUrl! } } });
    const user = await prisma.users.create({ data: { keycloak_id: randomUUID(), first_name: 'QA', last_name: 'Reset', email: `qa-reset-${randomUUID()}@example.test`, password_hash: await argon2.hash('Anterior123!'), status: 'ACTIVE' } });
    userId = user.id;
    await prisma.password_reset_tokens.create({ data: { user_id: user.id, token_hash: createHash('sha256').update(token).digest('hex'), expires_at: new Date(Date.now() + 60_000) } });
  });

  afterAll(async () => {
    if (!prisma) return;
    if (userId) {
      await prisma.password_reset_tokens.deleteMany({ where: { user_id: userId } });
      await prisma.users.delete({ where: { id: userId } });
    }
    await prisma.$disconnect();
  });

  it('dos solicitudes simultáneas dejan un éxito, un rechazo y una contraseña nueva', async () => {
    const auth = new AuthService(prisma as any, {} as any, {} as any, {} as any, {} as any);
    const result = await Promise.allSettled([auth.resetPassword(dto), auth.resetPassword(dto)]);
    expect(result.filter(row => row.status === 'fulfilled')).toHaveLength(1);
    expect(result.filter(row => row.status === 'rejected')).toHaveLength(1);
    const user = await prisma.users.findUniqueOrThrow({ where: { id: userId } });
    expect(await argon2.verify(user.password_hash!, dto.password)).toBe(true);
    expect((await prisma.password_reset_tokens.findUniqueOrThrow({ where: { token_hash: createHash('sha256').update(token).digest('hex') } })).used_at).not.toBeNull();
  });
});
