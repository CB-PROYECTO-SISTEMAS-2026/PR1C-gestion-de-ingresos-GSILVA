import { ConflictException, ForbiddenException } from '@nestjs/common';
import { QrBatchesService } from './qr-batches.service';
describe('QrBatchesService',()=>{
  const admin={user:{id:'7',globalRole:'ADMIN'}};
  function setup(){const tx:any={$queryRaw:jest.fn(),events:{findUnique:jest.fn().mockResolvedValue({id:3n,name:'Neon',access_mode:'PHYSICAL_WRISTBAND'})},qr_batches:{create:jest.fn().mockResolvedValue({id:5n,status:'GENERADO'})},access_credentials:{count:jest.fn().mockResolvedValue(0),createMany:jest.fn()}};const prisma:any={$transaction:jest.fn((callback)=>callback(tx)),qr_batches:{findMany:jest.fn().mockResolvedValue([])}};return{tx,prisma,service:new QrBatchesService(prisma)};}
  it('creates a physical QR batch with unique display codes and hashed encrypted tokens',async()=>{const{service,tx}=setup();const result=await service.create(admin,3n,3,2);expect(result).toMatchObject({id:'5',quantity:3,reserveQuantity:2,credentials:[{publicCode:'E3-00001'},{publicCode:'E3-00002'},{publicCode:'E3-00003'}]});const records=tx.access_credentials.createMany.mock.calls[0][0].data;expect(new Set(records.map((r:any)=>r.token_hash)).size).toBe(3);expect(records.every((r:any)=>r.token_ciphertext&&r.batch_id===5n)).toBe(true);});
  it('restricts generation to administrator',async()=>{const{service,tx}=setup();await expect(service.create({user:{globalRole:'USER'}},3n,2)).rejects.toBeInstanceOf(ForbiddenException);expect(tx.qr_batches.create).not.toHaveBeenCalled();});
  it('rejects a virtual access event',async()=>{const{service,tx}=setup();tx.events.findUnique.mockResolvedValue({id:3n,access_mode:'VIRTUAL_QR'});await expect(service.create(admin,3n,2)).rejects.toBeInstanceOf(ConflictException);expect(tx.qr_batches.create).not.toHaveBeenCalled();});
});
