import { BusinessService } from '../src/business/business.service';

const session = { user: { id: '2', globalRole: 'USER' }, currentAssignment: { id: '3', role: 'BUSINESS_USER', events: { id: '1' } } };

function fixture() {
  const products: any[] = [];
  const helpers: any[] = [];
  const tx: any = {
    $queryRaw: jest.fn(async () => [{ id: 4n }]),
    event_assignments: { findFirst: jest.fn(async () => ({ id: 3n })), updateMany: jest.fn(async () => ({ count: 1 })) },
    event_businesses: { findFirst: jest.fn(async ({ where }: any) => where.business_id === 5n ? { id: 8n } : null) },
    event_stores: { findFirst: jest.fn(async ({ where }: any) => [10n, 11n].includes(where.store_id) ? { id: where.store_id } : null), findMany: jest.fn(async () => [{ store_id: 10n }, { store_id: 11n }]), create: jest.fn(), update: jest.fn() },
    stores: { create: jest.fn(async ({ data }: any) => ({ ...data, id: 12n })), findFirst: jest.fn(async ({ where }: any) => where.business_id === 5n ? { id: where.id } : null), update: jest.fn() },
    store_products: { createMany: jest.fn(), upsert: jest.fn(async ({ create }: any) => ({ ...create, id: 1n })) },
    business_memberships: { findUnique: jest.fn(async () => ({ role: 'HELPER' })) },
    users: { findUnique: jest.fn(async () => ({ status: 'ACTIVE' })) },
    products: {
      findMany: jest.fn(async () => products),
      findFirst: jest.fn(async ({ where }: any) => products.find(p => p.id === where.id && p.business_id === where.business_id) || null),
      create: jest.fn(async ({ data }: any) => { const row = { ...data, id: BigInt(products.length + 1) }; products.push(row); return row; }),
      updateMany: jest.fn(async ({ where, data }: any) => { const row = products.find(p => p.id === where.id && p.business_id === where.business_id); if (!row) return { count: 0 }; Object.assign(row, data); return { count: 1 }; }),
      findUniqueOrThrow: jest.fn(async ({ where }: any) => products.find(p => p.id === where.id)),
    },
    helper_assignments: {
      findFirst: jest.fn(async ({ where }: any) => helpers.find(h => (!where.event_id || h.event_id === where.event_id) && (!where.user_id || h.user_id === where.user_id) && h.status === 'ACTIVA' && (!where.id || h.id === where.id)) || null),
      create: jest.fn(async ({ data }: any) => { const row = { ...data, id: BigInt(helpers.length + 1), status: 'ACTIVA', start_date: new Date(), end_date: null }; helpers.push(row); return row; }),
      update: jest.fn(async ({ where, data }: any) => { const row = helpers.find(h => h.id === where.id); Object.assign(row, data); return row; }),
      updateMany: jest.fn(async ({ where, data }: any) => { const row = helpers.find(h => h.id === where.id && h.status === where.status); if (!row) return { count: 0 }; Object.assign(row, data); return { count: 1 }; }),
      count: jest.fn(async ({ where }: any) => helpers.filter(h => h.event_id === where.event_id && h.user_id === where.user_id && h.status === where.status).length),
    },
  };
  const prisma: any = { ...tx, $transaction: jest.fn(async (callback: any) => callback(tx)) };
  return { service: new BusinessService(prisma), products, helpers, tx };
}

describe('negocio S3-07 y S3-08', () => {
  test('solo miembro activo del negocio crea y modifica sus productos', async () => {
    const { service, products } = fixture();
    const product = await service.createProduct(session, 1n, 5n, { name: 'Agua', description: 'Botella', pricePoints: '10.00' }) as any;
    expect(product.base_price).toBe('10');
    expect(products).toHaveLength(1);
    await expect(service.createProduct(session, 1n, 5n, { name: '  ', pricePoints: '10' })).rejects.toThrow('nombre requiere');
    await expect(service.createProduct(session, 1n, 6n, { name: 'Agua', pricePoints: '10' })).rejects.toThrow('No perteneces');
    await expect(service.updateProduct(session, 1n, 5n, 99n, { pricePoints: '20' })).rejects.toThrow('no encontrado');
    await expect(service.updateProduct({ user: { id: '4' } }, 1n, 5n, 1n, { pricePoints: '20' })).rejects.toThrow('asignación de negocio');
  });

  test('asignar y mover crea otra fila conservando tienda e historial anteriores', async () => {
    const { service, helpers } = fixture();
    const initial = await service.assignHelper(session, 1n, 5n, { userId: '4', storeId: '10' }) as any;
    expect(initial.store_id).toBe('10');
    const moved = await service.moveHelper(session, 1n, 5n, BigInt(initial.id), 11n) as any;
    expect(moved.store_id).toBe('11');
    expect(helpers).toHaveLength(2);
    expect(helpers[0].store_id).toBe(10n);
    expect(helpers[0].status).toBe('FINALIZADA');
    expect(helpers[0].end_date).toBeInstanceOf(Date);
    expect(helpers[1].status).toBe('ACTIVA');
  });

  test('desactivar conserva la fila y revoca el rol operativo', async () => {
    const { service, helpers, tx } = fixture();
    const assigned = await service.assignHelper(session, 1n, 5n, { userId: '4', storeId: '10' }) as any;
    await service.deactivateHelper(session, 1n, 5n, BigInt(assigned.id));
    expect(helpers).toHaveLength(1);
    expect(helpers[0].status).toBe('FINALIZADA');
    expect(helpers[0].end_date).toBeInstanceOf(Date);
    expect(tx.event_assignments.updateMany).toHaveBeenCalledTimes(1);
  });

  test('tiendas y disponibilidad permanecen aisladas por negocio', async () => {
    const { service, tx } = fixture();
    const product = await service.createProduct(session, 1n, 5n, { name: 'Agua', pricePoints: '10.00' }) as any;
    expect(tx.store_products.createMany).toHaveBeenCalledWith({ data: [{ store_id: 10n, product_id: 1n }, { store_id: 11n, product_id: 1n }], skipDuplicates: true });
    const store = await service.createStore(session, 1n, 5n, { name: 'Bebidas' }) as any;
    expect(store.id).toBe('12');
    expect(tx.event_stores.create).toHaveBeenCalledWith({ data: { event_id: 1n, store_id: 12n } });
    await service.storeProduct(session, 1n, 5n, 10n, BigInt(product.id), { isAvailable: false });
    expect(tx.store_products.upsert.mock.calls[0][0].update).toMatchObject({ is_available: false });
    expect(tx.store_products.upsert.mock.calls[0][0].update).not.toHaveProperty('price_override');
    await expect(service.storeProduct(session, 1n, 6n, 10n, BigInt(product.id), { isAvailable: false })).rejects.toThrow('No perteneces');
    await expect(service.createStore(session, 1n, 6n, { name: 'Ajena' })).rejects.toThrow('No perteneces');
  });
});
