import * as argon2 from 'argon2';
import { BadRequestException, ConflictException, UnauthorizedException } from '@nestjs/common';
import { AuthService } from '../src/auth/auth.service';
import { UsersService } from '../src/users/users.service';
import { PublicEventsService } from '../src/public-events/public-events.service';
import { RolesGuard } from '../src/common/roles.guard';
import { AuthController } from '../src/auth/auth.controller';
import { MailService } from '../src/mail/mail.service';

const baseUser={id:1n,keycloak_id:'uuid',password_hash:null,global_role:'USER',first_name:'Ana',last_name:'Rojas',email:'ana@uma.bo',document_number:'123456',phone:'70000000',profile_photo_asset_id:2n,status:'ACTIVE',terms_accepted_at:new Date(),email_verified_at:null,last_login_at:null,created_at:new Date(),updated_at:new Date()};
const sessionUser={...baseUser,media_assets_users_profile_photo_asset_idTomedia_assets:{id:2n,url:'https://img.test/a.jpg',mime_type:'image/jpeg'},event_assignments:[]};
const asset={provider:'CLOUDINARY' as const,publicId:'profiles/a',secureUrl:'https://img.test/a.jpg',mimeType:'image/jpeg',bytes:1000,width:500,height:500,originalFilename:'a.jpg'};
function mocks(){
  const tx:any={media_assets:{create:jest.fn().mockResolvedValue({id:2n}),update:jest.fn()},users:{create:jest.fn().mockResolvedValue({id:1n}),update:jest.fn()},password_reset_tokens:{updateMany:jest.fn().mockResolvedValue({count:1})},$queryRaw:jest.fn().mockResolvedValue([{id:9n,user_id:1n,expires_at:new Date(Date.now()+10000),used_at:null}])};
  const prisma:any={users:{findFirst:jest.fn(),findUnique:jest.fn().mockResolvedValue(sessionUser),update:jest.fn()},media_assets:{},password_reset_tokens:{create:jest.fn(),findUnique:jest.fn(),update:jest.fn()},events:{findMany:jest.fn(),findFirst:jest.fn()},event_assignments:{findMany:jest.fn()},$transaction:jest.fn(async(arg:any)=>typeof arg==='function'?arg(tx):Promise.all(arg))};
  const jwt:any={signAsync:jest.fn().mockResolvedValue('jwt')};
  const storage:any={uploadProfile:jest.fn().mockResolvedValue(asset),remove:jest.fn().mockResolvedValue(undefined)};
  const mail:any={sendPasswordReset:jest.fn().mockResolvedValue(undefined)};
  return{tx,prisma,jwt,storage,mail,service:new AuthService(prisma,jwt,storage,mail)};
}
const registerDto={firstName:'Ana',lastName:'Rojas',email:'ANA@UMA.BO',documentNumber:'123456',phone:'70000000',password:'Clave123',confirmPassword:'Clave123',termsAccepted:true};
const file={originalname:'a.jpg',mimetype:'image/jpeg',size:1000,buffer:Buffer.from('img')} as Express.Multer.File;

describe('Sprint 1 · autenticación',()=>{
  test('inicializa el servicio de correo al arrancar la API',()=>{
    const config:any={get:(_key:string,fallback:string|number)=>fallback};
    expect(new MailService(config)).toBeDefined();
  });
  test('registra cuenta y fotografía sin guardar password plano',async()=>{const m=mocks();m.prisma.users.findFirst.mockResolvedValue(null);const result=await m.service.register(registerDto,file);expect(m.storage.uploadProfile).toHaveBeenCalled();expect(m.tx.users.create).toHaveBeenCalled();const data=m.tx.users.create.mock.calls[0][0].data;expect(data.password_hash).not.toBe(registerDto.password);expect(await argon2.verify(data.password_hash,registerDto.password)).toBe(true);expect(result.token).toBe('jwt');});
  test('rechaza registro sin foto',async()=>{const m=mocks();await expect(m.service.register(registerDto)).rejects.toBeInstanceOf(BadRequestException);});
  test('rechaza correo duplicado',async()=>{const m=mocks();m.prisma.users.findFirst.mockResolvedValue(baseUser);await expect(m.service.register(registerDto,file)).rejects.toBeInstanceOf(ConflictException);});
  test('rechaza CI duplicado',async()=>{const m=mocks();m.prisma.users.findFirst.mockResolvedValue({...baseUser,email:'otra@uma.bo'});await expect(m.service.register(registerDto,file)).rejects.toBeInstanceOf(ConflictException);});
  test('login válido crea sesión',async()=>{const m=mocks();m.prisma.users.findFirst.mockResolvedValue({...baseUser,password_hash:await argon2.hash('Clave123')});const result=await m.service.login({email:'ana@uma.bo',password:'Clave123'});expect(result.token).toBe('jwt');expect(result.session.user.email).toBe('ana@uma.bo');});
  test('login inválido no revela el motivo',async()=>{const m=mocks();m.prisma.users.findFirst.mockResolvedValue({...baseUser,password_hash:await argon2.hash('Clave123')});await expect(m.service.login({email:'ana@uma.bo',password:'mal'})).rejects.toBeInstanceOf(UnauthorizedException);});
  test('logout elimina sesión y contexto',()=>{const m=mocks();const clearCookie=jest.fn();new AuthController(m.service).logout({clearCookie} as any);expect(clearCookie).toHaveBeenCalledWith('gi_session',{path:'/'});expect(clearCookie).toHaveBeenCalledWith('gi_context',{path:'/'});});
  test('/me reconstruye usuario y ruta',async()=>{const m=mocks();const s=await m.service.buildSession(1n);expect(s.user.id).toBe('1');expect(s.homeRoute).toBe('/app');});
  test('excluye asignaciones que todavía no iniciaron',async()=>{const m=mocks();await m.service.buildSession(1n);expect(m.prisma.users.findUnique).toHaveBeenCalledWith(expect.objectContaining({select:expect.objectContaining({event_assignments:expect.objectContaining({where:expect.objectContaining({start_date:{lte:expect.any(Date)}})})})}));});
  test('forgot-password almacena hash y envía correo',async()=>{const m=mocks();m.prisma.users.findFirst.mockResolvedValue(baseUser);await m.service.forgotPassword({email:'ana@uma.bo'});expect(m.prisma.password_reset_tokens.create).toHaveBeenCalled();const hash=m.prisma.password_reset_tokens.create.mock.calls[0][0].data.token_hash;expect(hash).toHaveLength(64);expect(m.mail.sendPasswordReset).toHaveBeenCalled();});
  test('forgot-password es neutro para correo inexistente',async()=>{const m=mocks();m.prisma.users.findFirst.mockResolvedValue(null);const r=await m.service.forgotPassword({email:'nadie@uma.bo'});expect(r.message).toContain('Si el correo');expect(m.mail.sendPasswordReset).not.toHaveBeenCalled();});
  test('reset-password válido consume el token dentro de una transacción bloqueada',async()=>{const m=mocks();const r=await m.service.resetPassword({token:'abc',password:'Nueva123',confirmPassword:'Nueva123'});expect(r.message).toContain('actualizada');expect(m.prisma.$transaction).toHaveBeenCalled();expect(m.tx.$queryRaw.mock.calls[0][0].join(' ')).toContain('FOR UPDATE');expect(m.tx.password_reset_tokens.updateMany).toHaveBeenCalledWith(expect.objectContaining({where:{id:9n,used_at:null}}));});
  test('rechaza token usado',async()=>{const m=mocks();m.tx.$queryRaw.mockResolvedValue([{id:9n,user_id:1n,expires_at:new Date(Date.now()+10000),used_at:new Date()}]);await expect(m.service.resetPassword({token:'abc',password:'Nueva123',confirmPassword:'Nueva123'})).rejects.toThrow('ya fue utilizado');});
  test('rechaza token vencido',async()=>{const m=mocks();m.tx.$queryRaw.mockResolvedValue([{id:9n,user_id:1n,expires_at:new Date(0),used_at:null}]);await expect(m.service.resetPassword({token:'abc',password:'Nueva123',confirmPassword:'Nueva123'})).rejects.toThrow('venció');});
  test('rechaza token inválido',async()=>{const m=mocks();m.tx.$queryRaw.mockResolvedValue([]);await expect(m.service.resetPassword({token:'no-existe',password:'Nueva123',confirmPassword:'Nueva123'})).rejects.toThrow('no es válido');});
});

describe('Sprint 1 · perfil, eventos y roles',()=>{
  test('actualiza perfil editable',async()=>{const m=mocks();const users=new UsersService(m.prisma,m.storage);m.prisma.users.findUnique.mockResolvedValue(sessionUser);const p=await users.update(1n,{firstName:'Ana María',phone:'71111111'});expect(m.prisma.users.update).toHaveBeenCalled();expect(p.email).toBe('ana@uma.bo');});
  test('actualiza foto primero y elimina la anterior después',async()=>{const m=mocks();const users=new UsersService(m.prisma,m.storage);m.prisma.users.findUnique.mockResolvedValue({...baseUser,media_assets_users_profile_photo_asset_idTomedia_assets:{public_id:'old'}});m.prisma.$transaction.mockImplementation(async(cb:any)=>cb({media_assets:{create:jest.fn().mockResolvedValue({id:3n})},users:{update:jest.fn()}}));await users.updatePhoto(1n,file);expect(m.storage.uploadProfile).toHaveBeenCalled();expect(m.storage.remove).toHaveBeenCalledWith('old');});
  test('lista solo eventos entregados por Prisma',async()=>{const m=mocks();m.prisma.events.findMany.mockResolvedValue([{id:1n,name:'Neon Pulse'}]);const events=await new PublicEventsService(m.prisma).list();expect(events[0].id).toBe('1');expect(m.prisma.events.findMany).toHaveBeenCalledWith(expect.objectContaining({where:expect.objectContaining({status:{in:['PROGRAMADO','ACTIVO']}})}));});
  test('guard bloquea rol incorrecto y permite admin',()=>{const reflector:any={getAllAndOverride:jest.fn().mockReturnValue(['SUPERVISOR'])};const guard=new RolesGuard(reflector);const context=(user:any)=>({getHandler:()=>null,getClass:()=>null,switchToHttp:()=>({getRequest:()=>({user})})}) as any;expect(guard.canActivate(context({user:{globalRole:'USER'},currentAssignment:{role:'HELPER'}}))).toBe(false);expect(guard.canActivate(context({user:{globalRole:'ADMIN'}}))).toBe(true);});
});
