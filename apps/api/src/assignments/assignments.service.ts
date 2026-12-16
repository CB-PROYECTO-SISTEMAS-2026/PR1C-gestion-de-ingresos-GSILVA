import { ForbiddenException, Injectable } from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';
import { serialize } from '../common/serialize';
import { describeWindow, operationWindows, windowDaySelect, windowStatus } from '../common/operation-window';
@Injectable()
export class AssignmentsService {
  constructor(private readonly prisma:PrismaService){}
  /** Todas las asignaciones (también finalizadas) con su ventana operativa, para el historial de la persona. */
  async mine(userId:bigint){
    const rows=await this.prisma.event_assignments.findMany({where:{user_id:userId},include:{event_assignment_days:{select:{event_day_id:true}},events:{select:{id:true,name:true,start_at:true,end_at:true,location:true,status:true,event_days:{select:windowDaySelect}}}},orderBy:{created_at:'desc'}});
    return serialize(rows.map(({events:{event_days,...event},...row})=>({...row,events:event,operation:describeWindow(windowStatus(operationWindows(row,event_days)))})));
  }
  async operatorContext(session:any,eventId:bigint){
    const assignment=session.currentAssignment;
    if(!assignment || BigInt(assignment.events.id)!==eventId || !['SUPERVISOR','RECARGADOR','BUSINESS_USER','HELPER','REFUND_OPERATOR'].includes(assignment.role)) throw new ForbiddenException('Selecciona una asignación operativa de este evento.');
    const userId=BigInt(session.user.id), now=new Date();
    const active=await this.prisma.event_assignments.findFirst({where:{id:BigInt(assignment.id),user_id:userId,event_id:eventId,role:assignment.role,status:'ACTIVA'},include:{event_assignment_days:{select:{event_day_id:true}},events:{select:{id:true,name:true,status:true,event_days:{select:windowDaySelect}}}}});
    if(!active) throw new ForbiddenException('Tu asignación en este evento no está activa.');
    if(active.role==='SUPERVISOR'&&!['ACCESOS','MANILLAS','AMBOS'].includes(active.scope||'')) throw new ForbiddenException('La especialidad de supervisión es inválida.');
    if(active.role==='BUSINESS_USER'){
      const business=await this.prisma.event_businesses.findFirst({where:{event_id:eventId,businesses:{business_memberships:{some:{user_id:userId}}}}});
      if(!business) throw new ForbiddenException('Tu negocio no participa en este evento.');
    }
    if(active.role==='HELPER'){
      const helper=await this.prisma.helper_assignments.findFirst({where:{event_id:eventId,user_id:userId,status:'ACTIVA',OR:[{end_date:null},{end_date:{gt:now}}],stores:{event_stores:{some:{event_id:eventId}}}}});
      if(!helper) throw new ForbiddenException('No tienes una tienda activa en este evento.');
    }
    const {event_days,...event}=active.events;
    return serialize({event,assignment:{id:active.id,role:active.role,scope:active.scope},operation:describeWindow(windowStatus(operationWindows(active,event_days),now))});
  }
}
