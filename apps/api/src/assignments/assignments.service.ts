import { BadRequestException, ForbiddenException, Injectable, NotFoundException } from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';
import { serialize } from '../common/serialize';
import { CreateAssignmentDto, UpdateAssignmentDto } from './assignment.dto';

@Injectable()
export class AssignmentsService {
  constructor(private readonly prisma:PrismaService){}

  async listForAdministration(){
    return serialize(await this.prisma.event_assignments.findMany({
      include:{users:{select:{id:true,first_name:true,last_name:true,email:true,global_role:true,status:true}},events:{select:{id:true,name:true,status:true,start_at:true,end_at:true}}},
      orderBy:[{created_at:'desc'},{id:'desc'}],
    }));
  }

  async listForEvent(eventId: bigint){
    return serialize(await this.prisma.event_assignments.findMany({
      where:{event_id:eventId},
      include:{users:{select:{id:true,first_name:true,last_name:true,email:true,global_role:true,status:true}},events:{select:{id:true,name:true,status:true,start_at:true,end_at:true}}},
      orderBy:[{created_at:'desc'},{id:'desc'}],
    }));
  }

  async userCandidates(search?:string){
    const query=search?.trim();
    return serialize(await this.prisma.users.findMany({
      where:{status:'ACTIVE',...(query?{OR:[
        {first_name:{contains:query,mode:'insensitive'}},
        {last_name:{contains:query,mode:'insensitive'}},
        {email:{contains:query,mode:'insensitive'}},
      ]}:{})},
      select:{id:true,first_name:true,last_name:true,email:true,global_role:true},
      orderBy:{first_name:'asc'},take:50,
    }));
  }

  async createForEvent(dto:CreateAssignmentDto){
    const userId=BigInt(dto.userId), eventId=BigInt(dto.eventId);
    const [user,event]=await Promise.all([
      this.prisma.users.findUnique({where:{id:userId},select:{id:true}}),
      this.prisma.events.findUnique({where:{id:eventId},select:{id:true}}),
    ]);
    if(!user) throw new NotFoundException('Usuario no encontrado.');
    if(!event) throw new NotFoundException('Evento no encontrado.');
    const roleData=this.assignmentRole(dto.role,dto.scope);
    const startDate=this.parseDate(dto.startDate) ?? new Date();
    const endDate=this.parseDate(dto.endDate);
    this.validateDateRange(startDate,endDate);
    const assignment=await this.prisma.event_assignments.create({data:{user_id:userId,event_id:eventId,...roleData,start_date:startDate,end_date:endDate,status:'ACTIVA'}});
    return serialize(assignment);
  }

  async updateForEvent(id:bigint,dto:UpdateAssignmentDto){
    const current=await this.prisma.event_assignments.findUnique({where:{id}});
    if(!current) throw new NotFoundException('Asignación no encontrada.');
    if(current.status!=='ACTIVA') throw new BadRequestException('Solo se pueden modificar asignaciones activas.');
    const role=dto.role??current.role;
    const scope=dto.scope??(role==='SUPERVISOR'?(current.scope??undefined):undefined);
    const roleData=this.assignmentRole(role,scope);
    const startDate=this.parseDate(dto.startDate)??current.start_date;
    const endDate=dto.endDate===undefined?current.end_date:this.parseDate(dto.endDate);
    this.validateDateRange(startDate,endDate);
    return serialize(await this.prisma.event_assignments.update({where:{id},data:{...roleData,start_date:startDate,end_date:endDate}}));
  }

  async finishForEvent(id:bigint){
    const current=await this.prisma.event_assignments.findUnique({where:{id},select:{id:true,status:true,start_date:true}});
    if(!current||current.status!=='ACTIVA') throw new NotFoundException('Asignación activa no encontrada.');
    const endDate=new Date(Math.max(Date.now(),current.start_date.getTime()));
    const result=await this.prisma.event_assignments.updateMany({where:{id,status:'ACTIVA'},data:{status:'FINALIZADA',end_date:endDate}});
    if(result.count!==1) throw new NotFoundException('Asignación activa no encontrada.');
    return {id:id.toString(),status:'FINALIZADA'};
  }

  private assignmentRole(role:string,scope?:string){
    if(role==='SUPERVISOR'){
      if(!scope) throw new BadRequestException('Selecciona la especialidad del supervisor.');
      return {role,scope};
    }
    if(scope) throw new BadRequestException('La especialidad solo corresponde al rol Supervisor.');
    return {role,scope:null};
  }

  private parseDate(value?:string|null){
    if(value===undefined||value===null) return value;
    const date=new Date(value);
    if(Number.isNaN(date.getTime())) throw new BadRequestException('La fecha de asignación no es válida.');
    return date;
  }

  private validateDateRange(startDate:Date,endDate:Date|null|undefined){
    if(endDate&&endDate<=startDate) throw new BadRequestException('La fecha final debe ser posterior a la fecha inicial.');
  }

  async mine(userId:bigint){ return serialize(await this.prisma.event_assignments.findMany({where:{user_id:userId},include:{events:{select:{id:true,name:true,start_at:true,end_at:true,location:true,status:true}},},orderBy:{created_at:'desc'}})); }
  async operatorContext(session:any,eventId:bigint){
    const assignment=session.currentAssignment;
    if(!assignment || BigInt(assignment.events.id)!==eventId || !['SUPERVISOR','RECARGADOR','BUSINESS_USER','HELPER','REFUND_OPERATOR'].includes(assignment.role)) throw new ForbiddenException('Selecciona una asignación operativa de este evento.');
    const userId=BigInt(session.user.id), now=new Date();
    const active=await this.prisma.event_assignments.findFirst({where:{id:BigInt(assignment.id),user_id:userId,event_id:eventId,role:assignment.role,status:'ACTIVA',start_date:{lte:now},OR:[{end_date:null},{end_date:{gt:now}}]},include:{events:{select:{id:true,name:true,status:true}}}});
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
    return serialize({event:active.events,assignment:{id:active.id,role:active.role,scope:active.scope}});
  }
}
