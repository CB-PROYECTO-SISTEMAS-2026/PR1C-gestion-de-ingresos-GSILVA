import { Injectable, NotFoundException } from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';
import { serialize } from '../common/serialize';
const select = { id:true,name:true,description:true,start_at:true,end_at:true,location:true,max_capacity:true,access_mode:true,wristband_cutoff_at:true,status:true,
  organizations:{select:{id:true,name:true}}, media_assets_events_banner_asset_idTomedia_assets:{select:{url:true,mime_type:true}}, media_assets_events_logo_asset_idTomedia_assets:{select:{url:true,mime_type:true}} };
@Injectable()
export class PublicEventsService {
  constructor(private readonly prisma:PrismaService){}
  list(){ return this.prisma.events.findMany({where:{status:{in:['PROGRAMADO','ACTIVO']},end_at:{gt:new Date()}},select,orderBy:{start_at:'asc'}}).then((events)=>serialize(events.map((event)=>this.accessSummary(event)))); }
  async one(id:bigint){ const event=await this.prisma.events.findFirst({where:{id,status:{in:['PROGRAMADO','ACTIVO']}},select}); if(!event)throw new NotFoundException('Evento no encontrado o no disponible.'); return serialize(this.accessSummary(event)); }
  private accessSummary<T extends {access_mode:string;wristband_cutoff_at:Date|null}>(event:T){const expired=event.wristband_cutoff_at!==null&&event.wristband_cutoff_at<=new Date();return {...event,effectiveAccessMode:event.access_mode==='VIRTUAL_QR'||expired?'VIRTUAL_QR':'PHYSICAL_WRISTBAND',physicalCutoffExpired:expired};}
}
