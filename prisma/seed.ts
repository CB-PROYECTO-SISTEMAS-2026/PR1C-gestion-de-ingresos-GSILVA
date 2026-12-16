import 'dotenv/config';
import {PrismaClient} from '@prisma/client';
import * as argon2 from 'argon2';
import {randomUUID} from 'node:crypto';
const prisma=new PrismaClient();
const accounts=[
  ['admin@qpass.dev','Administrador','QPass','ADMIN',null,null],
  ['user@qpass.dev','Usuario','Demo','USER',null,null],
  ['organizer@qpass.dev','Olivia','Organizadora','USER','ORGANIZER',null],
  ['supervisor.access@qpass.dev','Samuel','Accesos','USER','SUPERVISOR','ACCESOS'],
  ['supervisor.wristbands@qpass.dev','Sofía','Manillas','USER','SUPERVISOR','MANILLAS'],
  ['recharger@qpass.dev','René','Recargas','USER','RECARGADOR',null],
  ['business@qpass.dev','Bruno','Negocio','USER','BUSINESS_USER',null],
  ['helper@qpass.dev','Helena','Ayudante','USER','HELPER',null],
  ['refunds@qpass.dev','Rita','Devoluciones','USER','REFUND_OPERATOR',null],
] as const;
async function main(){
  if(process.env.SEED_TEST_USERS!=='true')throw new Error('Seed desactivado. Define SEED_TEST_USERS=true explícitamente.');
  const password=process.env.DEMO_PASSWORD;
  if(!password||password.length<10)throw new Error('DEMO_PASSWORD debe tener al menos 10 caracteres.');
  const hash=await argon2.hash(password,{type:argon2.argon2id});
  const event=await prisma.events.findFirst({where:{name:{contains:'Neon Pulse',mode:'insensitive'}},orderBy:{start_at:'desc'},include:{event_businesses:{select:{business_id:true}}}});
  for(let i=0;i<accounts.length;i++){
    const[email,first,last,globalRole,role,scope]=accounts[i];
    const user=await prisma.users.upsert({where:{email},update:{password_hash:hash,global_role:globalRole,status:'ACTIVE'},create:{keycloak_id:randomUUID(),password_hash:hash,global_role:globalRole,first_name:first,last_name:last,email,document_number:`DEMO-${String(i+1).padStart(3,'0')}`,phone:'70000000',status:'ACTIVE',terms_accepted_at:new Date()}});
    if(event&&role){const exists=await prisma.event_assignments.findFirst({where:{user_id:user.id,event_id:event.id,role,status:'ACTIVA'}});if(!exists)await prisma.event_assignments.create({data:{user_id:user.id,event_id:event.id,role,scope,status:'ACTIVA'}});}
    if(event&&role==='BUSINESS_USER'&&event.event_businesses.length===1){
      await prisma.business_memberships.upsert({where:{business_id_user_id:{business_id:event.event_businesses[0].business_id,user_id:user.id}},create:{business_id:event.event_businesses[0].business_id,user_id:user.id,role:'BUSINESS_USER'},update:{}});
    }
  }
  if(event&&event.event_businesses.length!==1)console.warn(`Cuenta negocio sin vincular: el evento tiene ${event.event_businesses.length} negocios. Asigna la membresía explícitamente.`);
  console.log(`Seed aplicado: ${accounts.length} cuentas; evento operativo: ${event?.name||'no encontrado'}.`);
}
main().finally(()=>prisma.$disconnect());
