import { SalesReportService } from './sales-report.service';

describe('SalesReportService', () => {
  const prisma = { event_assignments: { findFirst: jest.fn() }, sales: { findMany: jest.fn() } } as any;
  const service = new SalesReportService(prisma);
  beforeEach(() => jest.clearAllMocks());

  it('aggregates the confirmed event sales by business, store, product, and helper', async () => {
    prisma.sales.findMany.mockResolvedValue([{
      id: 30n, total: '17.00', created_at: new Date('2026-09-01'),
      stores: { id: 3n, name: 'Puesto 3', businesses: { id: 2n, name: 'UMA Store' } },
      users_sales_helper_idTousers: { id: 7n, first_name: 'Luis', last_name: 'Paz' },
      sale_items: [
        { quantity: 1, unit_price_snapshot: '10.00', subtotal: '10.00', products: { id: 11n, name: 'Agua' } },
        { quantity: 1, unit_price_snapshot: '7.00', subtotal: '7.00', products: { id: 12n, name: 'Snack' } },
      ],
    }]);

    const report = await service.report({ user: { id: '1', globalRole: 'ADMIN' } }, 9n);

    expect(prisma.sales.findMany).toHaveBeenCalledWith(expect.objectContaining({ where: { event_id: 9n, status: 'CONFIRMADA' } }));
    expect(report.summary).toEqual({ saleCount: 1, total: '17.00' });
    expect(report.byBusiness[0]).toMatchObject({ name: 'UMA Store', saleCount: 1, quantity: 2, total: '17.00' });
    expect(report.byProduct).toHaveLength(2);
    expect(report.byHelper[0].name).toBe('Luis Paz');
  });
});
