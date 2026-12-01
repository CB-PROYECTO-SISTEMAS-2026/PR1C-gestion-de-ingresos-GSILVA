import { WalletLotsService } from './wallet-lots.service';

describe('WalletLotsService', () => {
  const prisma = { wallet_lots: { findMany: jest.fn() } } as any;
  const service = new WalletLotsService(prisma);

  beforeEach(() => jest.clearAllMocks());

  it('rejects requests without an authenticated user', async () => {
    await expect(service.mine({})).rejects.toThrow('Inicia sesión');
  });

  it('filters by origin event and excludes expired funds from the available balance', async () => {
    prisma.wallet_lots.findMany.mockResolvedValue([
      { id: 1n, origin_event_id: 8n, original_amount: '20.00', remaining_amount: '10.00', expires_at: new Date('2020-01-01'), created_at: new Date('2019-01-01'), events: { id: 8n, name: 'Evento pasado' } },
      { id: 2n, origin_event_id: 8n, original_amount: '12.00', remaining_amount: '7.50', expires_at: null, created_at: new Date('2025-01-01'), events: { id: 8n, name: 'Evento pasado' } },
    ]);

    const result = await service.mine({ user: { id: '42' } }, '8');

    expect(prisma.wallet_lots.findMany).toHaveBeenCalledWith(expect.objectContaining({ where: { user_id: 42n, origin_event_id: 8n } }));
    expect(result.availableAmount).toBe('7.50');
    expect(result.items.map((lot: any) => lot.status)).toEqual(['VENCIDO', 'VIGENTE']);
    expect(result.items[0].availableAmount).toBe('0.00');
  });

  it('rejects an invalid event filter', async () => {
    await expect(service.mine({ user: { id: '42' } }, '8x')).rejects.toThrow('evento de origen');
  });
});
