import 'dotenv/config';
import {PrismaClient} from '@prisma/client';
import * as argon2 from 'argon2';
import {randomUUID} from 'node:crypto';
const prisma=new PrismaClient();
const accounts=[
  ['admin@uma.dev','Administrador','UMA','ADMIN',null,null],
  ['user@uma.dev','Usuario','Demo','USER',null,null],
  ['organizer@uma.dev','Olivia','Organizadora','USER','ORGANIZER',null],
  ['supervisor.access@uma.dev','Samuel','Accesos','USER','SUPERVISOR','ACCESOS'],
  ['supervisor.wristbands@uma.dev','Sofía','Manillas','USER','SUPERVISOR','MANILLAS'],
  ['recharger@uma.dev','René','Recargas','USER','RECARGADOR',null],
  ['business@uma.dev','Bruno','Negocio','USER','BUSINESS_USER',null],
  ['helper@uma.dev','Helena','Ayudante','USER','HELPER',null],
  ['refunds@uma.dev','Rita','Devoluciones','USER','REFUND_OPERATOR',null],
] as const;
async function main(){
  if(process.env.SEED_TEST_USERS!=='true')throw new Error('Seed desactivado. Define SEED_TEST_USERS=true explícitamente.');
  const password=process.env.DEMO_PASSWORD;
  if(!password||password.length<10)throw new Error('DEMO_PASSWORD debe tener al menos 10 caracteres.');
  const hash=await argon2.hash(password,{type:argon2.argon2id});
  const event=await prisma.events.findFirst({where:{name:{contains:'Neon Pulse',mode:'insensitive'}},orderBy:{start_at:'desc'}});
  for(let i=0;i<accounts.length;i++){
    const[email,first,last,globalRole,role,scope]=accounts[i];
    const user=await prisma.users.upsert({where:{email},update:{password_hash:hash,global_role:globalRole,status:'ACTIVE'},create:{keycloak_id:randomUUID(),password_hash:hash,global_role:globalRole,first_name:first,last_name:last,email,document_number:`DEMO-${String(i+1).padStart(3,'0')}`,phone:'70000000',status:'ACTIVE',terms_accepted_at:new Date()}});
    if(event&&role){const exists=await prisma.event_assignments.findFirst({where:{user_id:user.id,event_id:event.id,role,status:'ACTIVA'}});if(!exists)await prisma.event_assignments.create({data:{user_id:user.id,event_id:event.id,role,scope,status:'ACTIVA'}});}
  }
  console.log(`Seed aplicado: ${accounts.length} cuentas; evento operativo: ${event?.name||'no encontrado'}.`);
}
main().finally(()=>prisma.$disconnect());
