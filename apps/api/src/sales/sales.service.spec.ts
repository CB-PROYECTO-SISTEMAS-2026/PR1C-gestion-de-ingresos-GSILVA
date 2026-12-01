import { SalesService } from './sales.service';

describe('SalesService', () => {
  function setup() {
    const tx: any = {
      event_assignments: { findFirst: jest.fn().mockResolvedValue({ id: 10n, role: 'HELPER' }) },
      event_stores: { findFirst: jest.fn().mockResolvedValue({ id: 4n }) },
      helper_assignments: { findFirst: jest.fn().mockResolvedValue({ id: 11n }) },
      access_credentials: { findFirst: jest.fn().mockResolvedValue({ id: 20n, tickets: { event_id: 3n, status: 'APROBADO', beneficiary_user_id: 7n, users: { id: 7n, first_name: 'Ana', last_name: 'Rojas', media_assets_users_profile_photo_asset_idTomedia_assets: { url: 'https://img.example/photo.jpg' } } } }) },
      store_products: { findMany: jest.fn().mockResolvedValue([{ price_override: '12.50', products: { id: 5n, name: 'Agua', base_price: '10.00' } }]) },
      wallet_lots: { findMany: jest.fn().mockResolvedValue([{ remaining_amount: '20.00' }]) },
    };
    return { tx, service: new SalesService(tx) };
  }

  it('previews the scanned identity, photo, available balance, and server-priced total', async () => {
    const { tx, service } = setup();
    const result = await service.preview({ user: { id: '9' }, currentAssignment: { id: '10' } }, 3n, { token: 'qr-value', storeId: '4', items: [{ productId: '5', quantity: 2 }] });
    expect(result.user).toMatchObject({ firstName: 'Ana', lastName: 'Rojas', photoUrl: 'https://img.example/photo.jpg' });
    expect(result.availableBalance).toBe('20.00');
    expect(result.total).toBe('25.00');
    expect(result.sufficientBalance).toBe(false);
    expect(tx.store_products.findMany).toHaveBeenCalledWith(expect.objectContaining({ where: expect.objectContaining({ store_id: 4n, product_id: { in: [5n] } }) }));
  });
});
