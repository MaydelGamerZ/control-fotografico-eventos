# FotoControl Eventos

Gestión de eventos y control fotográfico para academias de baile (Next.js 16 · React · TypeScript · Tailwind CSS · Supabase · Vercel).

1. El **administrador** crea eventos y genera **enlaces privados** para las maestras.
2. Cada **maestra** abre su enlace (sin cuenta, sin contraseña, sin dar su nombre) y registra sus grupos y alumnas hasta la fecha límite.
3. El día del evento, el administrador usa el **modo sesión fotográfica**: 3 poses por alumna + 2 fotografías grupales por grupo, con guardado automático y sincronización entre dispositivos.

El sistema **no** captura ni almacena imágenes: solo controla las tomas. Incluye modo claro y oscuro.

## Rutas

| Ruta | Quién | Descripción |
| --- | --- | --- |
| `/admin/login` | Administrador | Inicio de sesión (usuario o correo) con Supabase Auth |
| `/admin` | Administrador | Dashboard |
| `/admin/eventos` · `/nuevo` · `/[id]` · `/[id]/editar` | Administrador | Eventos, grupos y alumnas; eliminar evento |
| `/admin/eventos/[id]/accesos` | Administrador | Crear, copiar, compartir por WhatsApp, regenerar y revocar enlaces de maestras |
| `/admin/eventos/[id]/sesion` | Administrador | Control fotográfico |
| `/maestra/[token]` | Maestra (enlace privado) | Panel con sus grupos |
| `/maestra/[token]/grupo/[id]` | Maestra | Nombre del grupo y lista de alumnas |

## Seguridad

- El navegador solo usa la clave **pública** (publishable/anon). No hay `service_role` en el código.
- **RLS activo** en todas las tablas; solo quien esté en `public.admins` lee o escribe directamente. El público no tiene acceso general a ninguna tabla.
- Las maestras operan únicamente mediante **funciones RPC** (`teacher_*`) que reciben el token del enlace, lo validan en el servidor y solo permiten tocar los grupos de **ese acceso**. Tokens de 244 bits, nunca IDs consecutivos.
- Revocar un enlace lo invalida de inmediato; regenerarlo crea uno nuevo y conserva los grupos. Un token revocado o regenerado deja de funcionar aunque la página esté abierta (se detecta en la siguiente acción).
- **La fecha límite se valida en el servidor** en cada operación (`event_is_open`); cambiar la hora del teléfono no sirve. Además una tarea `pg_cron` pasa a "cerradas" los eventos vencidos cada minuto aunque nadie tenga la app abierta.
- Creación de grupos idempotente (clave por envío): pulsar varias veces no duplica. Límite de frecuencia por IP y topes de grupos/alumnas.
- Las escrituras de la sesión fotográfica son **valores absolutos e idempotentes**; reintentar nunca invierte ni duplica un cambio.
- Los tokens se guardan en una tabla que solo el administrador puede leer (necesario para poder volver a copiar los enlaces).

## Instalación local

```bash
npm install
cp .env.example .env.local   # URL y clave pública de tu proyecto Supabase
npm run dev                  # http://localhost:3000
npm run typecheck && npm run build
```

| Variable | Descripción |
| --- | --- |
| `NEXT_PUBLIC_SUPABASE_URL` | URL del proyecto Supabase |
| `NEXT_PUBLIC_SUPABASE_ANON_KEY` | Clave publishable/anon |
| `NEXT_PUBLIC_APP_URL` | (opcional) origen de los enlaces de maestras; por omisión el dominio actual |

## Base de datos

Esquema completo en [`supabase/schema.sql`](supabase/schema.sql). Para un proyecto nuevo:

1. Ejecuta `supabase/schema.sql` en el SQL Editor.
2. (Recomendado) Activa `pg_cron` y programa el cierre automático (instrucciones al final del archivo).
3. Crea el usuario administrador en *Authentication → Users* y autorízalo:

```sql
insert into public.admins (user_id, username) select id, 'tuusuario' from auth.users where email = 'tu@correo.com';
```

## Pruebas de integración (contra Supabase real)

```bash
ADMIN_USER=tuusuario ADMIN_PASSWORD=... npm run test:api
```

`tests/api.mjs` cubre seguridad anónima, aislamiento entre accesos y eventos, registro, edición, cierre por estado y por fecha límite, revocación/regeneración, administración de grupos, sesión fotográfica, finalización y eliminación de eventos. Crea y borra sus propios datos.

## Flujo

1. **Crear evento** (nombre, academia, fecha, hora opcional y límite 1 o 2 días antes o personalizado, zona `America/Mazatlan`).
2. En **Accesos de maestras → Crear acceso**; copia o comparte el enlace por WhatsApp.
3. La maestra agrega grupos y alumnas; puede editar hasta el cierre.
4. **Iniciar sesión fotográfica** → marca 3 fotos por alumna, ausentes, 2 fotos grupales, **Finalizar grupo**; al terminar todos, **Finalizar evento**.

## Producción

- App: https://control-fotografico-eventos-maydelgamerzs-projects.vercel.app
- Panel: `/admin` · Enlaces de maestras: `/maestra/<token>`
- Cada push a `main` se despliega automáticamente en Vercel.
