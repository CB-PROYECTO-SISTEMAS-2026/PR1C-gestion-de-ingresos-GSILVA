import { ForbiddenException, Injectable, NotFoundException } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { PrismaService } from '../prisma/prisma.service';
import { serialize } from '../common/serialize';
import { EventManagementService } from '../event-management/event-management.service';
import { POINTS_PER_BOB, pointsExpiryOf } from '../wallet/wallet-spending';
import { stockStatus } from '../business/inventory';
import { effectiveEventStatus } from '../common/operation-window';

const dec = (value: Prisma.Decimal | number | string | null | undefined) => new Prisma.Decimal(value ?? 0);
/** Medianoche en Bolivia (UTC−4, sin horario de verano) del día `daysAgo` antes de `now`: los cortes diarios no dependen de la zona del servidor. */
export const boliviaMidnight = (now: Date, daysAgo = 0) => new Date(`${new Date(now.getTime() - 4 * 3_600_000 - daysAgo * 86_400_000).toISOString().slice(0, 10)}T00:00:00-04:00`);
const fixed = (value: Prisma.Decimal | number | string | null | undefined) => dec(value).toFixed(2);

/** Cifras reales para administración. Ningún valor es estimado: todo sale de ventas, ledger, accesos y órdenes. */
@Injectable()
export class ReportsService {
  constructor(private readonly prisma: PrismaService, private readonly events: EventManagementService) {}
  private assertAdmin(session: any) { if (session?.user?.globalRole !== 'ADMIN') throw new ForbiddenException('Solo administración consulta reportes.'); }

  async overview(session: any) {
    this.assertAdmin(session);
    const now = new Date();
    const since = boliviaMidnight(now, 13);
    const [eventCounts, tickets, pendingPayments, ledger, sales, inside, support, inventory, settlements, cash, series, upcoming, recent] = await Promise.all([
      this.prisma.$queryRaw<{ active: number; upcoming: number; finished: number; total: number }[]>`SELECT
        COUNT(*) FILTER (WHERE status = 'ACTIVO' OR (status = 'PROGRAMADO' AND start_at <= ${now} AND end_at > ${now}))::int AS active,
        COUNT(*) FILTER (WHERE status = 'PROGRAMADO' AND start_at > ${now})::int AS upcoming,
        COUNT(*) FILTER (WHERE status = 'FINALIZADO' OR (status <> 'CANCELADO' AND end_at <= ${now}))::int AS finished,
        COUNT(*)::int AS total FROM events`,
      this.prisma.$queryRaw<{ count: number; revenue: Prisma.Decimal | null }[]>`SELECT (SELECT COUNT(*) FROM tickets t JOIN orders o ON o.id = t.order_id WHERE t.status = 'VALIDA' AND o.status = 'APROBADA')::int AS count, (SELECT SUM(total_amount) FROM orders WHERE status = 'APROBADA') AS revenue`,
      this.prisma.orders.count({ where: { status: 'PENDIENTE_APROBACION' } }),
      this.prisma.$queryRaw<{ type: string; related: string | null; total: Prisma.Decimal | null; count: number }[]>`SELECT t.type, r.type AS related, SUM(t.amount) AS total, COUNT(*)::int AS count FROM wallet_transactions t LEFT JOIN wallet_transactions r ON r.id = t.related_transaction_id GROUP BY t.type, r.type`,
      this.prisma.$queryRaw<{ total: Prisma.Decimal | null; count: number }[]>`SELECT SUM(total) AS total, COUNT(*)::int AS count FROM sales WHERE status = 'CONFIRMADA'`,
      this.prisma.$queryRaw<{ count: number }[]>`SELECT COUNT(*)::int AS count FROM event_day_attendance a JOIN event_days d ON d.id = a.event_day_id WHERE a.presence_status = 'DENTRO' AND d.start_at <= ${now} AND d.end_at > ${now}`,
      this.prisma.support_tickets.count({ where: { status: { in: ['OPEN', 'IN_REVIEW'] } } }),
      this.prisma.store_inventory.findMany({ where: { is_active: true, events: { status: { in: ['PROGRAMADO', 'ACTIVO'] } } }, select: { stock_quantity: true, low_stock_threshold: true, is_active: true, products: { select: { name: true } }, stores: { select: { name: true, businesses: { select: { name: true } } } }, events: { select: { id: true, name: true } } } }),
      this.prisma.business_settlements.groupBy({ by: ['status'], _count: { _all: true }, _sum: { net_payable: true } }),
      this.prisma.cash_sessions.groupBy({ by: ['status'], _count: { _all: true } }),
      this.prisma.$queryRaw<{ day: string; tickets: Prisma.Decimal | null; recharges: Prisma.Decimal | null; sales: Prisma.Decimal | null }[]>`
        WITH days AS (SELECT generate_series((${since}::timestamptz AT TIME ZONE 'America/La_Paz')::date, (${now}::timestamptz AT TIME ZONE 'America/La_Paz')::date, interval '1 day')::date AS day)
        SELECT to_char(d.day, 'YYYY-MM-DD') AS day,
          (SELECT SUM(o.total_amount) FROM orders o WHERE o.status = 'APROBADA' AND (o.updated_at AT TIME ZONE 'America/La_Paz')::date = d.day) AS tickets,
          (SELECT SUM(w.amount) FROM wallet_transactions w WHERE w.type = 'RECARGA' AND (w.created_at AT TIME ZONE 'America/La_Paz')::date = d.day) AS recharges,
          (SELECT SUM(s.total) FROM sales s WHERE (s.created_at AT TIME ZONE 'America/La_Paz')::date = d.day) AS sales
        FROM days d ORDER BY d.day`,
      this.prisma.events.findMany({ where: { status: { in: ['PROGRAMADO', 'ACTIVO'] }, end_at: { gt: now } }, orderBy: { start_at: 'asc' }, take: 5, select: { id: true, name: true, start_at: true, end_at: true, status: true, max_capacity: true, primary_color: true, accent_color: true, media_assets_events_logo_asset_idTomedia_assets: { select: { url: true } }, media_assets_events_banner_asset_idTomedia_assets: { select: { url: true } }, _count: { select: { event_days: true } } } }),
      this.prisma.audit_logs.findMany({ orderBy: [{ created_at: 'desc' }, { id: 'desc' }], take: 8, select: { id: true, action_type: true, result: true, created_at: true, events: { select: { id: true, name: true } }, users: { select: { first_name: true, last_name: true } } } }),
    ]);
    const sum = (type: string, related: string | null = null) => ledger.filter(r => r.type === type && r.related === related).reduce((t, r) => t.plus(dec(r.total)), dec(0));
    const count = (type: string) => ledger.filter(r => r.type === type).reduce((n, r) => n + r.count, 0);
    const recharges = sum('RECARGA').plus(sum('REVERSION', 'RECARGA'));
    const refunds = sum('DEVOLUCION').plus(sum('REVERSION', 'DEVOLUCION')).negated();
    const outstanding = ledger.reduce((t, r) => t.plus(dec(r.total)), dec(0));
    const alerts = inventory.map(row => ({ event: row.events, business: row.stores.businesses.name, store: row.stores.name, product: row.products.name, stock: row.stock_quantity, status: stockStatus(row) })).filter(row => row.status !== 'DISPONIBLE');
    const capacities = await Promise.all(upcoming.map(event => this.events.capacity(event.id)));
    const settlementBy = (status: string) => settlements.find(s => s.status === status);
    return serialize({
      generatedAt: now, pointsPerBob: POINTS_PER_BOB,
      events: eventCounts[0],
      tickets: { approved: tickets[0]?.count ?? 0, revenue: fixed(tickets[0]?.revenue), pendingPayments },
      wallet: { recharges: recharges.div(POINTS_PER_BOB).toFixed(2), rechargeCount: count('RECARGA'), refunds: refunds.div(POINTS_PER_BOB).toFixed(2), refundCount: count('DEVOLUCION'), outstandingPoints: outstanding.toFixed(2), expiredPoints: sum('EXPIRACION').negated().toFixed(2) },
      sales: { points: fixed(sales[0]?.total), count: sales[0]?.count ?? 0 },
      inside: inside[0]?.count ?? 0,
      support: { open: support },
      stock: { low: alerts.filter(a => a.status === 'STOCK_BAJO').length, out: alerts.filter(a => a.status === 'AGOTADO').length, alerts: alerts.slice(0, 8) },
      settlements: { pending: settlementBy('PENDING')?._count._all ?? 0, approved: settlementBy('APPROVED')?._count._all ?? 0, approvedAmount: fixed(settlementBy('APPROVED')?._sum.net_payable), paidAmount: fixed(settlementBy('PAID')?._sum.net_payable) },
      cash: { open: cash.find(c => c.status === 'OPEN')?._count._all ?? 0, toReview: (cash.find(c => c.status === 'SUBMITTED')?._count._all ?? 0) + (cash.find(c => c.status === 'REVIEWED')?._count._all ?? 0) },
      series: series.map(row => ({ day: row.day, tickets: fixed(row.tickets), recharges: dec(row.recharges).div(POINTS_PER_BOB).toFixed(2), sales: fixed(row.sales) })),
      upcoming: upcoming.map((event, index) => ({ ...event, capacity: { total: capacities[index].total, confirmed: capacities[index].confirmed, reserved: capacities[index].reserved, days: capacities[index].days.length } })),
      recent,
    });
  }

  /**
   * Resumen comparativo de TODOS los eventos (una fila por evento) y alertas de stock vigentes.
   * Cada cifra sale del ledger, ventas, accesos y órdenes del evento; nada es estimado.
   */
  async eventsSummary(session: any) {
    this.assertAdmin(session);
    const rows = await this.prisma.$queryRaw<{ id: bigint; name: string; status: string; start_at: Date; end_at: Date; location: string | null; max_capacity: number; primary_color: string | null; accent_color: string | null; tickets: number; revenue: Prisma.Decimal | null; pending: number; entries: number; recharges: Prisma.Decimal | null; sales: Prisma.Decimal | null; sales_count: number; refunds: Prisma.Decimal | null; outstanding: Prisma.Decimal | null; cash_diff: Prisma.Decimal | null; open_cash: number; settled: Prisma.Decimal | null; to_settle: Prisma.Decimal | null }[]>`
      SELECT e.id, e.name, e.status, e.start_at, e.end_at, e.location, e.max_capacity, e.primary_color, e.accent_color,
        (SELECT COUNT(*) FROM tickets t JOIN orders o ON o.id = t.order_id WHERE t.event_id = e.id AND t.status = 'VALIDA' AND o.status = 'APROBADA')::int AS tickets,
        (SELECT SUM(total_amount) FROM orders WHERE event_id = e.id AND status = 'APROBADA') AS revenue,
        (SELECT COUNT(*) FROM orders WHERE event_id = e.id AND status = 'PENDIENTE_APROBACION')::int AS pending,
        (SELECT COUNT(*) FROM access_logs WHERE event_id = e.id AND action = 'ENTRY' AND result = 'AUTHORIZED')::int AS entries,
        (SELECT SUM(w.amount) FROM wallet_transactions w LEFT JOIN wallet_transactions r ON r.id = w.related_transaction_id WHERE w.event_id = e.id AND (w.type = 'RECARGA' OR (w.type = 'REVERSION' AND r.type = 'RECARGA'))) AS recharges,
        (SELECT SUM(total) FROM sales WHERE event_id = e.id AND status = 'CONFIRMADA') AS sales,
        (SELECT COUNT(*) FROM sales WHERE event_id = e.id AND status = 'CONFIRMADA')::int AS sales_count,
        (SELECT -SUM(w.amount) FROM wallet_transactions w LEFT JOIN wallet_transactions r ON r.id = w.related_transaction_id WHERE w.event_id = e.id AND (w.type = 'DEVOLUCION' OR (w.type = 'REVERSION' AND r.type = 'DEVOLUCION'))) AS refunds,
        (SELECT SUM(amount) FROM wallet_transactions WHERE event_id = e.id) AS outstanding,
        (SELECT SUM(difference) FROM cash_sessions WHERE event_id = e.id AND status <> 'OPEN') AS cash_diff,
        (SELECT COUNT(*) FROM cash_sessions WHERE event_id = e.id AND status = 'OPEN')::int AS open_cash,
        (SELECT SUM(net_payable) FROM business_settlements WHERE event_id = e.id AND status = 'PAID') AS settled,
        (SELECT SUM(net_payable) FROM business_settlements WHERE event_id = e.id AND status IN ('PENDING', 'APPROVED')) AS to_settle
      FROM events e ORDER BY e.start_at DESC`;
    const inventory = await this.prisma.store_inventory.findMany({ where: { is_active: true, events: { status: { in: ['PROGRAMADO', 'ACTIVO'] } } }, select: { stock_quantity: true, low_stock_threshold: true, is_active: true, products: { select: { name: true } }, stores: { select: { name: true, businesses: { select: { name: true } } } }, events: { select: { id: true, name: true } } } });
    const alerts = inventory.map(row => ({ event: row.events, business: row.stores.businesses.name, store: row.stores.name, product: row.products.name, stock: row.stock_quantity, threshold: row.low_stock_threshold, status: stockStatus(row) })).filter(row => row.status !== 'DISPONIBLE').sort((a, b) => a.stock - b.stock);
    return serialize({ generatedAt: new Date(), events: rows.map(r => ({ ...r, status: effectiveEventStatus(r), revenue: fixed(r.revenue), recharges: fixed(r.recharges), sales: fixed(r.sales), refunds: fixed(r.refunds), outstanding: fixed(r.outstanding), cash_diff: fixed(r.cash_diff), settled: fixed(r.settled), to_settle: fixed(r.to_settle) })), alerts });
  }

  /** Negocios asociados de toda la plataforma: tiendas, catálogo, representantes, eventos, ventas y liquidaciones. */
  async businessesOverview(session: any) {
    this.assertAdmin(session);
    const businesses = await this.prisma.businesses.findMany({ orderBy: { name: 'asc' }, select: {
      id: true, name: true, created_at: true,
      stores: { select: { id: true, name: true }, orderBy: { name: 'asc' } },
      products: { where: { is_active: true }, select: { id: true, name: true, base_price: true }, orderBy: { name: 'asc' } },
      business_memberships: { select: { role: true, users: { select: { id: true, first_name: true, last_name: true, email: true, media_assets_users_profile_photo_asset_idTomedia_assets: { select: { url: true } } } } } },
      event_businesses: { select: { events: { select: { id: true, name: true, status: true, start_at: true, end_at: true } } } },
    } });
    const totals = await this.prisma.$queryRaw<{ business_id: bigint; sales: Prisma.Decimal | null; count: number }[]>`SELECT st.business_id, SUM(s.total) AS sales, COUNT(s.id)::int AS count FROM sales s JOIN stores st ON st.id = s.store_id WHERE s.status = 'CONFIRMADA' GROUP BY st.business_id`;
    const settlements = await this.prisma.business_settlements.groupBy({ by: ['business_id', 'status'], _sum: { net_payable: true }, _count: { _all: true } });
    return serialize(businesses.map(b => {
      const total = totals.find(t => t.business_id === b.id);
      const of = (status: string) => settlements.find(s => s.business_id === b.id && s.status === status);
      return {
        id: b.id, name: b.name, created_at: b.created_at, stores: b.stores, products: b.products,
        representatives: b.business_memberships.filter(m => m.role === 'BUSINESS_USER').map(m => ({ id: m.users.id, first_name: m.users.first_name, last_name: m.users.last_name, email: m.users.email, photo: m.users.media_assets_users_profile_photo_asset_idTomedia_assets?.url ?? null })),
        helpers: b.business_memberships.filter(m => m.role === 'HELPER').length,
        events: b.event_businesses.map(e => ({ ...e.events, status: effectiveEventStatus(e.events) })).sort((x, y) => +y.start_at - +x.start_at),
        sales: fixed(total?.sales), salesCount: total?.count ?? 0,
        paid: fixed(of('PAID')?._sum.net_payable), pending: dec(of('PENDING')?._sum.net_payable).plus(dec(of('APPROVED')?._sum.net_payable)).toFixed(2),
      };
    }));
  }

  /** Personal QPass asignado en todos los eventos (sin negocios ni ayudantes), con su última actividad registrada. */
  async staffOverview(session: any) {
    this.assertAdmin(session);
    const rows = await this.prisma.event_assignments.findMany({
      where: { role: { in: ['ORGANIZER', 'SUPERVISOR', 'RECARGADOR', 'REFUND_OPERATOR'] } },
      orderBy: [{ events: { start_at: 'desc' } }, { role: 'asc' }],
      select: { id: true, role: true, scope: true, status: true, can_pay_settlements: true, active_from: true, active_until: true, created_at: true,
        event_assignment_days: { select: { event_days: { select: { name: true, day_date: true } } } },
        users: { select: { id: true, first_name: true, last_name: true, email: true, phone: true, last_login_at: true, media_assets_users_profile_photo_asset_idTomedia_assets: { select: { url: true } } } },
        events: { select: { id: true, name: true, status: true, start_at: true, end_at: true, primary_color: true, accent_color: true } } },
    });
    const activity = await this.prisma.audit_logs.groupBy({ by: ['actor_user_id', 'event_id'], where: { actor_user_id: { in: [...new Set(rows.map(r => r.users.id))] } }, _count: { _all: true }, _max: { created_at: true } });
    return serialize(rows.map(r => {
      const act = activity.find(a => a.actor_user_id === r.users.id && a.event_id === r.events.id);
      return { id: r.id, role: r.role, scope: r.scope, status: r.status, canPay: r.can_pay_settlements, activeFrom: r.active_from, activeUntil: r.active_until, days: r.event_assignment_days.map(d => d.event_days.name || d.event_days.day_date), user: { id: r.users.id, name: `${r.users.first_name} ${r.users.last_name}`, email: r.users.email, phone: r.users.phone, lastLogin: r.users.last_login_at, photo: r.users.media_assets_users_profile_photo_asset_idTomedia_assets?.url ?? null }, event: { ...r.events, status: effectiveEventStatus(r.events) }, operations: act?._count._all ?? 0, lastActivity: act?._max.created_at ?? null };
    }));
  }

  async eventReport(session: any, eventId: bigint) {
    this.assertAdmin(session);
    const found = await this.prisma.events.findUnique({ where: { id: eventId }, select: { id: true, name: true, start_at: true, end_at: true, status: true, max_capacity: true, points_expire_at: true, points_expiration_processed_at: true, location: true, venue_name: true, primary_color: true, accent_color: true } });
    if (!found) throw new NotFoundException('Evento no encontrado.');
    const event = { ...found, status: effectiveEventStatus(found) };
    const [capacity, types, orders, access, ledger, operators, wallets, businesses, products, inventory, cash, settlements] = await Promise.all([
      this.events.capacity(eventId),
      this.prisma.$queryRaw<{ id: bigint; name: string; price: Prisma.Decimal; quota: number | null; sold: number; revenue: Prisma.Decimal | null; days: number }[]>`SELECT tt.id, tt.name, tt.price, tt.quota,
        COUNT(t.id) FILTER (WHERE t.status = 'VALIDA' AND o.status = 'APROBADA')::int AS sold,
        SUM(t.unit_price_snapshot) FILTER (WHERE t.status = 'VALIDA' AND o.status = 'APROBADA') AS revenue,
        (SELECT COUNT(*) FROM ticket_type_days d WHERE d.ticket_type_id = tt.id)::int AS days
        FROM ticket_types tt LEFT JOIN tickets t ON t.ticket_type_id = tt.id LEFT JOIN orders o ON o.id = t.order_id
        WHERE tt.event_id = ${eventId} GROUP BY tt.id ORDER BY tt.created_at`,
      this.prisma.orders.groupBy({ by: ['status'], where: { event_id: eventId }, _count: { _all: true }, _sum: { total_amount: true } }),
      this.prisma.$queryRaw<{ day_id: bigint; action: string; result: string; count: number }[]>`SELECT event_day_id AS day_id, action, result, COUNT(*)::int AS count FROM access_logs WHERE event_id = ${eventId} GROUP BY 1, 2, 3`,
      this.prisma.$queryRaw<{ type: string; related: string | null; total: Prisma.Decimal | null; count: number }[]>`SELECT t.type, r.type AS related, SUM(t.amount) AS total, COUNT(*)::int AS count FROM wallet_transactions t LEFT JOIN wallet_transactions r ON r.id = t.related_transaction_id WHERE t.event_id = ${eventId} GROUP BY t.type, r.type`,
      this.prisma.$queryRaw<{ operator_id: bigint; first_name: string; last_name: string; type: string; total: Prisma.Decimal; count: number }[]>`SELECT t.operator_id, u.first_name, u.last_name, t.type, SUM(t.amount) AS total, COUNT(*)::int AS count FROM wallet_transactions t JOIN users u ON u.id = t.operator_id WHERE t.event_id = ${eventId} AND t.type IN ('RECARGA','DEVOLUCION') GROUP BY 1, 2, 3, 4 ORDER BY total DESC`,
      this.prisma.$queryRaw<{ wallets: number; with_balance: number; balance: Prisma.Decimal | null; expired: number }[]>`SELECT COUNT(*)::int AS wallets, COUNT(*) FILTER (WHERE b.balance > 0)::int AS with_balance, SUM(GREATEST(b.balance, 0)) AS balance, COUNT(*) FILTER (WHERE w.status = 'EXPIRADA')::int AS expired
        FROM event_wallets w LEFT JOIN LATERAL (SELECT COALESCE(SUM(amount), 0) AS balance FROM wallet_transactions WHERE wallet_id = w.id) b ON true WHERE w.event_id = ${eventId}`,
      this.prisma.$queryRaw<{ business_id: bigint; name: string; total: Prisma.Decimal | null; count: number }[]>`SELECT b.id AS business_id, b.name, SUM(s.total) AS total, COUNT(s.id)::int AS count FROM event_businesses eb JOIN businesses b ON b.id = eb.business_id LEFT JOIN stores st ON st.business_id = b.id LEFT JOIN sales s ON s.store_id = st.id AND s.event_id = ${eventId} WHERE eb.event_id = ${eventId} GROUP BY b.id ORDER BY total DESC NULLS LAST`,
      this.prisma.$queryRaw<{ product: string; business: string; quantity: number; total: Prisma.Decimal }[]>`SELECT p.name AS product, b.name AS business, SUM(i.quantity)::int AS quantity, SUM(i.subtotal) AS total FROM sale_items i JOIN sales s ON s.id = i.sale_id JOIN products p ON p.id = i.product_id JOIN businesses b ON b.id = p.business_id WHERE s.event_id = ${eventId} GROUP BY p.id, b.name ORDER BY total DESC LIMIT 15`,
      this.prisma.store_inventory.findMany({ where: { event_id: eventId }, select: { stock_quantity: true, low_stock_threshold: true, is_active: true, products: { select: { name: true } }, stores: { select: { name: true, businesses: { select: { name: true } } } } }, orderBy: { stock_quantity: 'asc' } }),
      this.prisma.cash_sessions.findMany({ where: { event_id: eventId }, orderBy: { id: 'desc' }, select: { id: true, status: true, role: true, opened_at: true, closed_at: true, expected_amount: true, declared_amount: true, difference: true, operator: { select: { first_name: true, last_name: true } } } }),
      this.prisma.business_settlements.findMany({ where: { event_id: eventId }, orderBy: { id: 'desc' }, select: { id: true, code: true, status: true, sales_count: true, gross_points: true, net_payable: true, requested_at: true, paid_at: true, businesses: { select: { name: true } } } }),
    ]);
    const sum = (type: string, related: string | null = null) => ledger.filter(r => r.type === type && r.related === related).reduce((t, r) => t.plus(dec(r.total)), dec(0));
    const count = (type: string) => ledger.filter(r => r.type === type).reduce((n, r) => n + r.count, 0);
    const inside = await this.prisma.event_day_attendance.groupBy({ by: ['event_day_id'], where: { event_id: eventId, presence_status: 'DENTRO' }, _count: { _all: true } });
    const salesTotal = businesses.reduce((t, b) => t.plus(dec(b.total)), dec(0));
    return serialize({
      generatedAt: new Date(), event: { ...event, points_expire_at: pointsExpiryOf(event) },
      capacity, ticketTypes: types.map(t => ({ ...t, revenue: fixed(t.revenue) })),
      orders: orders.map(o => ({ status: o.status, count: o._count._all, amount: fixed(o._sum.total_amount) })),
      access: capacity.days.map(day => {
        const of = (action: string, result: string) => access.find(a => a.day_id === day.id && a.action === action && a.result === result)?.count ?? 0;
        return { dayId: day.id, label: day.name || day.date, entries: of('ENTRY', 'AUTHORIZED'), exits: of('EXIT', 'AUTHORIZED'), denied: of('ENTRY', 'DENIED') + of('EXIT', 'DENIED'), inside: inside.find(i => i.event_day_id === day.id)?._count._all ?? 0 };
      }),
      wallet: {
        recharges: sum('RECARGA').plus(sum('REVERSION', 'RECARGA')).toFixed(2), rechargeCount: count('RECARGA'),
        purchases: sum('COMPRA').negated().toFixed(2), purchaseCount: count('COMPRA'),
        refunds: sum('DEVOLUCION').plus(sum('REVERSION', 'DEVOLUCION')).negated().toFixed(2), refundCount: count('DEVOLUCION'),
        adjustments: sum('AJUSTE').toFixed(2), expired: sum('EXPIRACION').negated().toFixed(2),
        outstanding: fixed(wallets[0]?.balance), wallets: wallets[0]?.wallets ?? 0, walletsWithBalance: wallets[0]?.with_balance ?? 0, walletsExpired: wallets[0]?.expired ?? 0,
        operators: operators.map(o => ({ name: `${o.first_name} ${o.last_name}`, type: o.type, total: dec(o.total).abs().toFixed(2), count: o.count })),
      },
      sales: { total: salesTotal.toFixed(2), byBusiness: businesses.map(b => ({ ...b, total: fixed(b.total) })), topProducts: products.map(p => ({ ...p, total: fixed(p.total) })) },
      inventory: inventory.map(row => ({ business: row.stores.businesses.name, store: row.stores.name, product: row.products.name, stock: row.stock_quantity, threshold: row.low_stock_threshold, status: stockStatus(row) })),
      cash: cash.map(c => ({ ...c, operator: `${c.operator.first_name} ${c.operator.last_name}` })),
      settlements,
    });
  }
}
