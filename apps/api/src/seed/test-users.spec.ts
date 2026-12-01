import {testAccounts} from './test-users';

describe('cuentas de prueba del sprint',()=>{
  it('incluye cuentas globales y roles operativos con supervisores separados por especialidad',()=>{
    const byEmail=new Map(testAccounts.map(([email,first,last,globalRole,role,scope])=>[email,{first,last,globalRole,role,scope}]));

    expect(byEmail.get('admin@uma.dev')?.globalRole).toBe('ADMIN');
    expect(byEmail.get('user@uma.dev')?.globalRole).toBe('USER');
    expect(byEmail.get('organizer@uma.dev')?.role).toBe('ORGANIZER');
    expect(byEmail.get('supervisor.access@uma.dev')).toMatchObject({globalRole:'USER',role:'SUPERVISOR',scope:'ACCESOS'});
    expect(byEmail.get('supervisor.wristbands@uma.dev')).toMatchObject({globalRole:'USER',role:'SUPERVISOR',scope:'MANILLAS'});
    expect(byEmail.get('recharger@uma.dev')?.role).toBe('RECARGADOR');
    expect(byEmail.get('business@uma.dev')?.role).toBe('BUSINESS_USER');
    expect(byEmail.get('helper@uma.dev')?.role).toBe('HELPER');
    expect(byEmail.get('refunds@uma.dev')?.role).toBe('REFUND_OPERATOR');
    expect(new Set(testAccounts.map(([email])=>email)).size).toBe(testAccounts.length);
  });
});
