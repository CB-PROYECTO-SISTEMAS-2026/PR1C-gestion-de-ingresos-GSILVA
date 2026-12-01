import { ForbiddenException, NotFoundException } from '@nestjs/common';
import { AccessModeService } from './access-mode.service';
describe('AccessModeService',()=>{
  const admin={user:{globalRole:'ADMIN'}};
  it('lists events for admin only',async()=>{const prisma:any={events:{findMany:jest.fn().mockResolvedValue([])}};const service=new AccessModeService(prisma);await expect(service.list({user:{globalRole:'USER'}})).rejects.toBeInstanceOf(ForbiddenException);await service.list(admin);expect(prisma.events.findMany).toHaveBeenCalledWith(expect.objectContaining({select:expect.objectContaining({access_mode:true})}));});
  it('updates a selected event to a supported access method',async()=>{const prisma:any={events:{findUnique:jest.fn().mockResolvedValue({id:2n}),update:jest.fn().mockResolvedValue({id:2n,name:'Neon',access_mode:'VIRTUAL_QR'})}};const service=new AccessModeService(prisma);await expect(service.update(admin,2n,'VIRTUAL_QR')).resolves.toMatchObject({access_mode:'VIRTUAL_QR'});expect(prisma.events.update).toHaveBeenCalledWith({where:{id:2n},data:{access_mode:'VIRTUAL_QR'},select:{id:true,name:true,access_mode:true}});});
  it('rejects an unknown event',async()=>{const prisma:any={events:{findUnique:jest.fn().mockResolvedValue(null),update:jest.fn()}};await expect(new AccessModeService(prisma).update(admin,2n,'VIRTUAL_QR')).rejects.toBeInstanceOf(NotFoundException);});
});
