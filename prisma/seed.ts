import 'dotenv/config';
import {PrismaClient} from '@prisma/client';
import * as argon2 from 'argon2';
import {randomUUID} from 'node:crypto';
import {testAccounts} from '../apps/api/src/seed/test-users';
const prisma=new PrismaClient();
async function main(){
  if(process.env.SEED_TEST_USERS!=='true')throw new Error('Seed desactivado. Define SEED_TEST_USERS=true explícitamente.');
  const password=process.env.DEMO_PASSWORD;
  if(!password||password.length<10)throw new Error('DEMO_PASSWORD debe tener al menos 10 caracteres.');
  const hash=await argon2.hash(password,{type:argon2.argon2id});
  const event=await prisma.events.findFirst({where:{name:{contains:'Neon Pulse',mode:'insensitive'}},orderBy:{start_at:'desc'}});
  for(let i=0;i<testAccounts.length;i++){
    const[email,first,last,globalRole,role,scope]=testAccounts[i];
    const user=await prisma.users.upsert({where:{email},update:{password_hash:hash,global_role:globalRole,status:'ACTIVE'},create:{keycloak_id:randomUUID(),password_hash:hash,global_role:globalRole,first_name:first,last_name:last,email,document_number:`DEMO-${String(i+1).padStart(3,'0')}`,phone:'70000000',status:'ACTIVE',terms_accepted_at:new Date()}});
    if(event&&role){const exists=await prisma.event_assignments.findFirst({where:{user_id:user.id,event_id:event.id,role,status:'ACTIVA'}});if(!exists)await prisma.event_assignments.create({data:{user_id:user.id,event_id:event.id,role,scope,status:'ACTIVA'}});}
  }
  console.log(`Seed aplicado: ${testAccounts.length} cuentas; evento operativo: ${event?.name||'no encontrado'}.`);
}
main().finally(()=>prisma.$disconnect());
