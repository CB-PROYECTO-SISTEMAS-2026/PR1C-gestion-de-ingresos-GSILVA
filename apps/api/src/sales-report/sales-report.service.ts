import { ForbiddenException, Injectable } from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';
import { serialize } from '../common/serialize';

type Metric = { id: string; name: string; saleCount: number; quantity: number; totalCents: number };
@Injectable()
export class SalesReportService {
  constructor(private readonly prisma: PrismaService) {}

  async report(session: any, eventId: bigint) {
    const userId = BigInt(session?.user?.id ?? 0);
    if (!userId) throw new ForbiddenException('Inicia sesión para consultar el reporte.');
    const role = session?.currentAssignment?.role;
    const isAdmin = session?.user?.globalRole === 'ADMIN';
    let where: any = { event_id: eventId, status: 'CONFIRMADA' };
    if (!isAdmin) {
      const now = new Date();
      const assignment = await this.prisma.event_assignments.findFirst({ where: { id: BigInt(session?.currentAssignment?.id ?? 0), user_id: userId, event_id: eventId, role: { in: ['ORGANIZER', 'BUSINESS_USER', 'HELPER'] }, status: 'ACTIVA', start_date: { lte: now }, OR: [{ end_date: null }, { end_date: { gt: now } }] }, select: { role: true } });
      if (!assignment) throw new ForbiddenException('No tienes acceso al reporte de este evento.');
      if (assignment.role === 'BUSINESS_USER') where.stores = { businesses: { business_memberships: { some: { user_id: userId } } } };
      if (assignment.role === 'HELPER') where.helper_id = userId;
    }
    const sales = await this.prisma.sales.findMany({ where, include: { stores: { select: { id: true, name: true, businesses: { select: { id: true, name: true } } } }, users_sales_helper_idTousers: { select: { id: true, first_name: true, last_name: true } }, sale_items: { include: { products: { select: { id: true, name: true } } } } }, orderBy: [{ created_at: 'desc' }, { id: 'desc' }] });
    const business = new Map<string, Metric>(), stores = new Map<string, Metric>(), products = new Map<string, Metric>(), helpers = new Map<string, Metric>();
    const metric = (map: Map<string, Metric>, id: bigint, name: string) => { const key = id.toString(); let value = map.get(key); if (!value) { value = { id: key, name, saleCount: 0, quantity: 0, totalCents: 0 }; map.set(key, value); } return value; };
    let totalCents = 0;
    const history = sales.map((sale) => {
      const amountCents = Math.round(Number(sale.total) * 100);
      totalCents += amountCents;
      const businessMetric = metric(business, sale.stores.businesses.id, sale.stores.businesses.name);
      const storeMetric = metric(stores, sale.stores.id, sale.stores.name);
      const helperMetric = metric(helpers, sale.users_sales_helper_idTousers.id, `${sale.users_sales_helper_idTousers.first_name} ${sale.users_sales_helper_idTousers.last_name}`);
      for (const entry of [businessMetric, storeMetric, helperMetric]) { entry.saleCount += 1; entry.totalCents += amountCents; }
      for (const item of sale.sale_items) {
        const quantity = item.quantity, subtotal = Math.round(Number(item.subtotal) * 100);
        const productMetric = metric(products, item.products.id, item.products.name);
        for (const entry of [businessMetric, storeMetric, helperMetric]) entry.quantity += quantity;
        productMetric.saleCount += 1; productMetric.quantity += quantity; productMetric.totalCents += subtotal;
      }
      return { id: sale.id, total: sale.total, createdAt: sale.created_at, business: sale.stores.businesses, store: sale.stores, helper: sale.users_sales_helper_idTousers, items: sale.sale_items.map((item) => ({ product: item.products, quantity: item.quantity, unitPrice: item.unit_price_snapshot, subtotal: item.subtotal })) };
    });
    const ordered = (map: Map<string, Metric>) => [...map.values()].map((item) => ({ ...item, total: (item.totalCents / 100).toFixed(2) })).sort((a, b) => b.totalCents - a.totalCents);
    return serialize({ summary: { saleCount: sales.length, total: (totalCents / 100).toFixed(2) }, byBusiness: ordered(business), byStore: ordered(stores), byProduct: ordered(products), byHelper: ordered(helpers), history });
  }
}
