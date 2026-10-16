# Usuarios de prueba

El seed es aditivo e idempotente por correo. Está desactivado por defecto y nunca concede permisos comparando emails en el código del producto.

```bash
# En .env (no en Git):
SEED_TEST_USERS=true
DEMO_PASSWORD=una-clave-segura-de-desarrollo
npm run seed
```

Todos usan el valor local de `DEMO_PASSWORD`:

| Perfil | Correo | Ruta esperada |
|---|---|---|
| Admin global | `admin@uma.dev` | `/admin` |
| Asistente | `user@uma.dev` | `/app` |
| Organizador | `organizer@uma.dev` | `/organizer` |
| Supervisor accesos | `supervisor.access@uma.dev` | `/supervisor/access` |
| Supervisor manillas | `supervisor.wristbands@uma.dev` | `/supervisor/wristbands` |
| Recargador | `recharger@uma.dev` | `/recharger` |
| Negocio | `business@uma.dev` | `/business` |
| Ayudante | `helper@uma.dev` | `/helper` |
| Devoluciones | `refunds@uma.dev` | `/refunds` |

Las asignaciones operativas se enlazan al evento más reciente cuyo nombre contiene “Neon Pulse”. Admin y asistente no requieren asignación. Si Neon Pulse no existe, las cuentas se crean y el seed informa que no enlazó evento.

Estas cuentas técnicas se crean sin foto para no subir nueve copias automáticas. El registro público sí exige foto. Para una demo completa, cada usuario puede cargarla desde Perfil.
