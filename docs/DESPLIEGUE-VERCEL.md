# Despliegue en Vercel con Supabase

En Vercel, React compilado (`dist/`) se publica como sitio estático y la API Express funciona como **una función serverless** (`api/index.js`). La base de datos es **Supabase**. La configuración ya está en `vercel.json`.

| Pieza | Dónde queda |
|---|---|
| Portal, login y panel (React) | Archivos estáticos de Vercel |
| API `/api/...` y Swagger `/api/docs/` | Función `api/index.js` |
| Datos, cuentas y CV | Supabase (PostgreSQL) |
| Correos, Calendar y Drive | Cuenta Google del equipo (`paula.herrera.aqua@gmail.com`) |

## 1. Supabase

1. En el proyecto de Supabase, botón **Connect** → **Transaction pooler** (puerto **6543**). Copia la URL y reemplaza `[YOUR-PASSWORD]` por la contraseña de la base. Vercel no tiene IPv6, así que se usa el *pooler*, no la conexión directa.
2. **Project Settings → Database → SSL Configuration → Download certificate**. Abre el archivo `.crt` con un editor de texto: su contenido es el certificado raíz (`-----BEGIN CERTIFICATE-----` …). Con él la app verifica que se conecta al servidor real de Supabase.

## 2. Preparar desde un PC (una sola vez)

En la carpeta del proyecto, con `npm ci` hecho, pon en `.env`:

```bash
DATABASE_URL=postgresql://postgres.xxxx:CONTRASEÑA@aws-0-xx.pooler.supabase.com:6543/postgres?sslrootcert=./prod-ca-2021.crt
```

(guarda el certificado descargado en la carpeta del proyecto con ese nombre; `.gitignore` excluye los `.crt`, así no se sube a GitHub). Luego:

```bash
npm run db:init           # crea en Supabase las tablas que falten; conserva los datos existentes
npm run db:ver -- usuarios   # revisa qué cuentas existen (ver nota sobre cuentas @demo.cl)
npm run usuario:crear     # cuenta de Paula: paula.herrera.aqua@gmail.com, rol analista
npm run google:autorizar  # entra como Paula; guarda GOOGLE_REFRESH_TOKEN, GMAIL_REMITENTE y CORREO_EQUIPO en .env
npm run datos:presentacion   # opcional: cuentas del equipo, casos de ejemplo y ofertas para la presentación
```

`npm run google:autorizar` se ejecuta en el PC porque Google redirige a `127.0.0.1`. Los valores que deja en `.env` se copian después a Vercel. Los pasos de Google Cloud están en [INTEGRACIONES.md](INTEGRACIONES.md).

> Si `npm run db:ver -- usuarios` muestra cuentas `@demo.cl`, alguien cargó datos de prueba en Supabase. Su contraseña (`Aqua2026`) es pública: cámbiala con `npm run usuario:restablecer -- --email <correo>` o elimina esas cuentas en Supabase.

## 3. Proyecto en Vercel

1. Sube el proyecto a GitHub y en Vercel elige **Add New → Project → Import** con ese repositorio. Vercel lee `vercel.json` (no hace falta elegir framework).
2. En **Settings → Environment Variables** (entorno *Production*) agrega:

| Variable | Valor |
|---|---|
| `DATABASE_URL` | URL del Transaction pooler, **sin** `sslrootcert` |
| `DATABASE_CA_CERT` | Contenido completo del certificado `.crt` de Supabase |
| `JWT_SECRET` | Texto aleatorio de 64 caracteres (por ejemplo, el que generó `npm run configurar` en `.env`) |
| `CRON_SECRET` | Otro texto aleatorio; Vercel lo usa para el respaldo diario de la cola |
| `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET`, `GOOGLE_REFRESH_TOKEN` | Copiados de `.env` |
| `GMAIL_REMITENTE`, `CORREO_EQUIPO` | `paula.herrera.aqua@gmail.com` (copiados de `.env`) |
| `GOOGLE_CALENDAR_ID`, `GOOGLE_CALENDAR_TIME_ZONE` | `primary` y `America/Santiago` |

`NODE_ENV=production` lo pone Vercel: la cookie de sesión queda `Secure` y se exige `JWT_SECRET` de 32+ caracteres. `APP_ORIGIN` no es necesario; los enlaces de los correos usan el dominio de producción del proyecto. Configúralo solo si usas un dominio propio (por ejemplo `https://empleos.aquachile.cl`).

3. **Deploy**. Cada cambio que se suba a la rama principal se vuelve a desplegar solo.

## 4. Comprobar

- `https://TU-PROYECTO.vercel.app/api/salud` → `{"ok":true}` (conexión a Supabase correcta).
- `/oportunidades`, `/login` con la cuenta de Paula y `/api/docs/`.
- Una postulación de prueba con `armando.lacas67@gmail.com`: llega la confirmación a Armando y el aviso "Nuevo postulante" a Paula.

Si `/api/salud` responde 500, revisa **Deployments → Logs** de la función: un mensaje "Configuración incompleta" indica la variable que falta; un error de certificado indica que `DATABASE_CA_CERT` no corresponde al proyecto.

## Diferencias con el servidor local

- **CV y documentos de hasta 4 MB.** Vercel acepta peticiones de hasta 4,5 MB, por eso el límite bajó de 5 a 4 MB en toda la app.
- **Cola de correos, Calendar y Drive.** No hay un proceso permanente: las tareas se envían al terminar cada petición a la API (con `waitUntil`) y, como respaldo, Vercel Cron llama una vez al día a `/api/integraciones/procesar` (plan gratuito: un Cron diario). Lo que falle queda en el panel para reintentar.
- **Base de datos.** En Vercel siempre es Supabase; la base embebida de `.data` no se incluye en la función.
- **Comandos de administración** (`db:init`, `db:ver`, `usuario:crear`, `usuario:restablecer`, `google:autorizar`) se ejecutan desde un PC con el `.env` apuntando a Supabase.
- **Google en modo Prueba** invalida el token a los 7 días. Para producción publica la app OAuth (Google Auth Platform → Público → Publicar app) y vuelve a ejecutar `npm run google:autorizar`; luego actualiza `GOOGLE_REFRESH_TOKEN` en Vercel.
