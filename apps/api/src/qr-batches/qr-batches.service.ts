import { BadRequestException, ConflictException, ForbiddenException, Injectable, NotFoundException } from '@nestjs/common';
import { createCipheriv, createHash, randomBytes } from 'node:crypto';
import { PrismaService } from '../prisma/prisma.service';
import { serialize } from '../common/serialize';

const hashToken=(token:string)=>createHash('sha256').update(token).digest('hex');
const encryptionKey=()=>createHash('sha256').update(`uma-credentials-v1:${process.env.AUTH_SECRET||'dev-only-change-me'}`).digest();
function encryptToken(token:string){const iv=randomBytes(12);const cipher=createCipheriv('aes-256-gcm',encryptionKey(),iv);const encrypted=Buffer.concat([cipher.update(token,'utf8'),cipher.final()]);return Buffer.concat([iv,cipher.getAuthTag(),encrypted]).toString('base64url');}

@Injectable()
export class QrBatchesService {
  constructor(private readonly prisma:PrismaService){}
  private assertAdmin(session:any){if(session?.user?.globalRole!=='ADMIN')throw new ForbiddenException('Solo administración genera lotes QR físicos.');}
  async list(session:any,eventId:bigint){this.assertAdmin(session);return serialize(await this.prisma.qr_batches.findMany({where:{event_id:eventId},select:{id:true,quantity:true,reserve_quantity:true,status:true,created_at:true,access_credentials:{select:{id:true,public_code:true,status:true},orderBy:{id:'asc'}}},orderBy:{created_at:'desc'}}));}
  async create(session:any,eventId:bigint,quantity:number,reserveQuantity=0){
    this.assertAdmin(session);
    if(!Number.isInteger(quantity)||quantity<1||quantity>500)throw new BadRequestException('El lote debe tener entre 1 y 500 códigos.');
    if(!Number.isInteger(reserveQuantity)||reserveQuantity<0||reserveQuantity>500)throw new BadRequestException('La reserva debe estar entre 0 y 500 códigos.');
    return serialize(await this.prisma.$transaction(async(tx)=>{
      await tx.$queryRaw`SELECT id FROM events WHERE id = ${eventId} FOR UPDATE`;
      const event=await tx.events.findUnique({where:{id:eventId},select:{id:true,name:true,access_mode:true}});
      if(!event)throw new NotFoundException('Evento no encontrado.');
      if(event.access_mode!=='PHYSICAL_WRISTBAND')throw new ConflictException('Los lotes físicos solo se generan para eventos con manilla habilitada.');
      const batch=await tx.qr_batches.create({data:{event_id:eventId,quantity,reserve_quantity:reserveQuantity,created_by:BigInt(session.user.id)}});
      const existing=await tx.access_credentials.count({where:{event_id:eventId,type:'PHYSICAL'}});
      const credentials=Array.from({length:quantity},(_,index)=>{
        const token=randomBytes(32).toString('base64url');
        return {event_id:eventId,batch_id:batch.id,type:'PHYSICAL',status:'DISPONIBLE',public_code:`E${eventId}-${String(existing+index+1).padStart(5,'0')}`,token_hash:hashToken(token),token_ciphertext:encryptToken(token)};
      });
      await tx.access_credentials.createMany({data:credentials});
      return {id:batch.id,eventId,quantity,reserveQuantity,status:batch.status,credentials:credentials.map(({public_code})=>({publicCode:public_code,status:'DISPONIBLE'}))};
    },{timeout:60000}));
  }
}
