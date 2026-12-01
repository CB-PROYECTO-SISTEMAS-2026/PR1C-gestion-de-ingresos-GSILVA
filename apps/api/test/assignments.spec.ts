import { BadRequestException, NotFoundException } from '@nestjs/common';
import { AssignmentsService } from '../src/assignments/assignments.service';

describe('Sprint 1 · asignaciones por evento',()=>{
  function setup(){
    const prisma:any={
      users:{findUnique:jest.fn().mockResolvedValue({id:7n})},
      events:{findUnique:jest.fn().mockResolvedValue({id:12n})},
      event_assignments:{
        findMany:jest.fn().mockResolvedValue([]),
        findUnique:jest.fn(),
        create:jest.fn().mockResolvedValue({id:30n,user_id:7n,event_id:12n,role:'SUPERVISOR',scope:'ACCESOS',status:'ACTIVA'}),
        update:jest.fn().mockResolvedValue({id:30n,user_id:7n,event_id:12n,role:'HELPER',scope:null,status:'ACTIVA'}),
        updateMany:jest.fn().mockResolvedValue({count:1}),
      },
    };
    return {prisma,service:new AssignmentsService(prisma)};
  }

  it('stores an operational role on the event assignment, leaving the global user role untouched',async()=>{
    const {prisma,service}=setup();
    await service.createForEvent({userId:'7',eventId:'12',role:'SUPERVISOR',scope:'ACCESOS'});
    expect(prisma.event_assignments.create).toHaveBeenCalledWith(expect.objectContaining({data:expect.objectContaining({user_id:7n,event_id:12n,role:'SUPERVISOR',scope:'ACCESOS',status:'ACTIVA'})}));
    expect(prisma.users.update).toBeUndefined();
  });

  it('requires a specialty for supervisors',async()=>{
    const {service}=setup();
    await expect(service.createForEvent({userId:'7',eventId:'12',role:'SUPERVISOR'} as any)).rejects.toBeInstanceOf(BadRequestException);
  });

  it('does not accept a supervisor specialty for other roles',async()=>{
    const {service}=setup();
    await expect(service.createForEvent({userId:'7',eventId:'12',role:'HELPER',scope:'ACCESOS'} as any)).rejects.toBeInstanceOf(BadRequestException);
  });

  it('finishes an assignment without deleting the user or changing the global role',async()=>{
    const {prisma,service}=setup();
    prisma.event_assignments.findUnique.mockResolvedValue({id:30n,status:'ACTIVA',start_date:new Date(Date.now()+60_000)});
    await service.finishForEvent(30n);
    expect(prisma.event_assignments.updateMany).toHaveBeenCalledWith(expect.objectContaining({where:{id:30n,status:'ACTIVA'},data:expect.objectContaining({status:'FINALIZADA',end_date:expect.any(Date)})}));
    expect(prisma.users.update).toBeUndefined();
  });

  it('rejects a final event assignment instead of changing unrelated user state',async()=>{
    const {prisma,service}=setup();
    prisma.event_assignments.findUnique.mockResolvedValue({id:30n,status:'FINALIZADA',start_date:new Date()});
    await expect(service.finishForEvent(30n)).rejects.toBeInstanceOf(NotFoundException);
    expect(prisma.event_assignments.updateMany).not.toHaveBeenCalled();
  });
});
