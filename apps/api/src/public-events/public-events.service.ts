import { Injectable, NotFoundException } from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';
import { serialize } from '../common/serialize';
const select = { id:true,name:true,description:true,start_at:true,end_at:true,location:true,max_capacity:true,access_mode:true,status:true,
  organizations:{select:{id:true,name:true}}, media_assets_events_banner_asset_idTomedia_assets:{select:{url:true,mime_type:true}}, media_assets_events_logo_asset_idTomedia_assets:{select:{url:true,mime_type:true}} };
@Injectable()
export class PublicEventsService {
  constructor(private readonly prisma:PrismaService){}
  list(){ return this.prisma.events.findMany({where:{status:{in:['PROGRAMADO','ACTIVO']},end_at:{gt:new Date()}},select,orderBy:{start_at:'asc'}}).then(serialize); }
  async one(id:bigint){ const event=await this.prisma.events.findFirst({where:{id,status:{in:['PROGRAMADO','ACTIVO']}},select}); if(!event)throw new NotFoundException('Evento no encontrado o no disponible.'); return serialize(event); }
}
