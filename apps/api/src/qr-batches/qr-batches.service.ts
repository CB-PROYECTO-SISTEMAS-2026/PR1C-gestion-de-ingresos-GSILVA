import { BadRequestException, ConflictException, ForbiddenException, Injectable, NotFoundException } from '@nestjs/common';
import { createCipheriv, createDecipheriv, createHash, randomBytes } from 'node:crypto';
import { PDFDocument, StandardFonts, rgb } from 'pdf-lib';
import * as QRCode from 'qrcode';
import { PrismaService } from '../prisma/prisma.service';
import { serialize } from '../common/serialize';

const hashToken=(token:string)=>createHash('sha256').update(token).digest('hex');
const encryptionKey=()=>createHash('sha256').update(`uma-credentials-v1:${process.env.AUTH_SECRET||'dev-only-change-me'}`).digest();
function encryptToken(token:string){const iv=randomBytes(12);const cipher=createCipheriv('aes-256-gcm',encryptionKey(),iv);const encrypted=Buffer.concat([cipher.update(token,'utf8'),cipher.final()]);return Buffer.concat([iv,cipher.getAuthTag(),encrypted]).toString('base64url');}
function decryptToken(value:string){const data=Buffer.from(value,'base64url');const decipher=createDecipheriv('aes-256-gcm',encryptionKey(),data.subarray(0,12));decipher.setAuthTag(data.subarray(12,28));return Buffer.concat([decipher.update(data.subarray(28)),decipher.final()]).toString('utf8');}
export const A4={width:595.28,height:841.89};
export function qrLayout(sizeMm:number){if(!Number.isInteger(sizeMm)||sizeMm<20||sizeMm>50)throw new BadRequestException('El tamaño personalizado debe estar entre 20 y 50 mm.');const mm=72/25.4;const qrPoints=sizeMm*mm;const padding=2*mm;const labelHeight=7*mm;const cellWidth=qrPoints+padding*2;const cellHeight=qrPoints+labelHeight+padding;const margin=10*mm;const cols=Math.max(1,Math.floor((A4.width-margin*2)/cellWidth));const rows=Math.max(1,Math.floor((A4.height-margin*2)/cellHeight));return{qrPoints,padding,labelHeight,cellWidth,cellHeight,cols,rows,perPage:cols*rows,position:(index:number)=>({x:(A4.width-cols*cellWidth)/2+(index%cols)*cellWidth,y:A4.height-margin-(Math.floor(index/cols)+1)*cellHeight})};}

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
  async pdf(session:any,eventId:bigint,batchId:bigint,sizeMm:number){
    this.assertAdmin(session);
    const layout=qrLayout(sizeMm);
    const batch=await this.prisma.qr_batches.findFirst({where:{id:batchId,event_id:eventId},select:{id:true,size_mm:true,events:{select:{name:true}},access_credentials:{select:{public_code:true,token_ciphertext:true},orderBy:{id:'asc'}}}});
    if(!batch)throw new NotFoundException('Lote no encontrado para este evento.');
    if(batch.access_credentials.some((credential)=>!credential.token_ciphertext))throw new ConflictException('El lote contiene credenciales antiguas que no se pueden reimprimir.');
    const pdf=await PDFDocument.create();const bold=await pdf.embedFont(StandardFonts.HelveticaBold);const regular=await pdf.embedFont(StandardFonts.Helvetica);const eventName=batch.events.name.normalize('NFD').replace(/\p{Diacritic}/gu,'').replace(/[^\x20-\x7E]/g,'').slice(0,32).toUpperCase();let page=pdf.addPage([A4.width,A4.height]);
    for(let i=0;i<batch.access_credentials.length;i++){if(i>0&&i%layout.perPage===0)page=pdf.addPage([A4.width,A4.height]);const{x,y}=layout.position(i%layout.perPage);const credential=batch.access_credentials[i];const png=await QRCode.toBuffer(decryptToken(credential.token_ciphertext!),{type:'png',errorCorrectionLevel:'M',margin:4,width:600});const image=await pdf.embedPng(png);page.drawRectangle({x,y,width:layout.cellWidth,height:layout.cellHeight,borderColor:rgb(.82,.82,.86),borderWidth:.4,borderDashArray:[2,2]});page.drawImage(image,{x:x+layout.padding,y:y+layout.labelHeight,width:layout.qrPoints,height:layout.qrPoints});page.drawText(credential.public_code,{x:x+layout.padding,y:y+layout.labelHeight-10,size:sizeMm>=30?8:6.5,font:bold,color:rgb(0,0,0)});page.drawText(eventName,{x:x+layout.padding,y:y+layout.labelHeight-17,size:5,font:regular,color:rgb(.35,.35,.4)});}
    return{buffer:Buffer.from(await pdf.save()),filename:`UMA-lote-${batch.id}-${sizeMm}mm.pdf`};
  }
}
