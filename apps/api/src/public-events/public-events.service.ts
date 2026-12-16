import { Injectable, NotFoundException } from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';
import { serialize } from '../common/serialize';
import { pointsExpiryOf } from '../wallet/wallet-spending';
import { effectiveEventStatus } from '../common/operation-window';

const select = { id:true,name:true,description:true,start_at:true,end_at:true,location:true,venue_name:true,address:true,latitude:true,longitude:true,primary_color:true,accent_color:true,max_capacity:true,access_mode:true,status:true,points_expire_at:true,
  organizations:{select:{id:true,name:true}}, media_assets_events_banner_asset_idTomedia_assets:{select:{url:true,mime_type:true}}, media_assets_events_logo_asset_idTomedia_assets:{select:{url:true,mime_type:true}},
  event_days:{where:{status:'ACTIVO'},select:{id:true,day_date:true,name:true,start_at:true,end_at:true},orderBy:{start_at:'asc' as const}},
  ticket_types:{where:{is_active:true},select:{id:true,name:true,description:true,price:true,quota:true,ticket_type_days:{select:{event_day_id:true}}},orderBy:{price:'asc' as const}} };

@Injectable()
export class PublicEventsService {
  constructor(private readonly prisma:PrismaService){}
  private shape(event: any) {
    const activeDays = event.event_days.length;
    const status = effectiveEventStatus(event);
    return { ...event, status, on_sale: status === 'PROGRAMADO' || status === 'ACTIVO', points_expire_at: pointsExpiryOf(event), ticket_types: event.ticket_types.map(({ ticket_type_days, ...type }: any) => {
      const dayIds = ticket_type_days.map((d: any) => d.event_day_id.toString());
      return { ...type, day_ids: dayIds, full_pass: activeDays > 1 && dayIds.length === activeDays };
    }), price_from: event.ticket_types.length ? event.ticket_types[0].price : null };
  }
  /** Próximos y en curso; los cancelados que aún no ocurrieron se muestran con su estado (sin compra) para quien tenía planes. */
  async list(){ const rows=await this.prisma.events.findMany({where:{status:{in:['PROGRAMADO','ACTIVO','CANCELADO']},end_at:{gt:new Date()}},select,orderBy:{start_at:'asc'}}); return serialize(rows.map(row=>this.shape(row))); }
  /**
   * Cifras reales para la portada: eventos realizados, ciudades, entradas emitidas, ingresos registrados en puerta y
   * ventas sin efectivo. Solo agregados; nunca datos de personas. Incluye los últimos eventos realizados (galería).
   */
  async stats(){
    const now=new Date();
    const [counts]=await this.prisma.$queryRaw<{events:number;cities:number;tickets:number;entries:number;sales:number;businesses:number}[]>`SELECT
      (SELECT COUNT(*) FROM events WHERE status <> 'CANCELADO')::int AS events,
      (SELECT COUNT(DISTINCT location) FROM events WHERE status <> 'CANCELADO')::int AS cities,
      (SELECT COUNT(*) FROM tickets t JOIN orders o ON o.id = t.order_id WHERE t.status = 'VALIDA' AND o.status = 'APROBADA')::int AS tickets,
      (SELECT COUNT(*) FROM access_logs WHERE action = 'ENTRY' AND result = 'AUTHORIZED')::int AS entries,
      (SELECT COUNT(*) FROM sales WHERE status = 'CONFIRMADA')::int AS sales,
      (SELECT COUNT(*) FROM businesses)::int AS businesses`;
    const past=await this.prisma.events.findMany({where:{status:{not:'CANCELADO'},end_at:{lte:now}},orderBy:{end_at:'desc'},take:6,select:{id:true,name:true,location:true,start_at:true,primary_color:true,accent_color:true,media_assets_events_banner_asset_idTomedia_assets:{select:{url:true}}}});
    return serialize({...counts,past});
  }
  /** El detalle también responde para eventos finalizados o cancelados (enlaces compartidos): la web muestra el estado y oculta la compra. */
  async one(id:bigint){ const event=await this.prisma.events.findFirst({where:{id},select}); if(!event)throw new NotFoundException('Evento no encontrado o no disponible.'); return serialize(this.shape(event)); }
}
