# Guía para la presentación

Lo que la comisión suele pedir en vivo: **mostrar el flujo, mostrar la base de datos, mostrar Swagger, correr los tests y explicar cómo funciona el JWT y el backend**. Esta guía deja cada punto listo con los comandos y qué decir. El orden por minutos está en [DEMOSTRACION.md](DEMOSTRACION.md).

## 0. Antes de empezar (el día anterior)

1. **Cargar los datos de presentación** desde un PC con el `.env` apuntando a Supabase (o a la base local si presentan desde el PC):

   ```bash
   npm run usuario:crear        # solo si aún no existe la cuenta de Paula
   npm run datos:presentacion   # pide una contraseña para las cuentas nuevas
   ```

   Agrega, sin borrar nada: las evaluadoras **Camila Rojas, Diego Muñoz y Fernanda Soto** y el analista **Rodrigo Lagos** (`@demo.cl`, con la contraseña que escriban), **12 candidatos** con solicitudes en las cuatro etapas, **7 evaluaciones**, y **5 ofertas publicadas**, entre ellas **"Supervisor de producción"**, que calza con el CV de Armando. La cuenta de Paula (`paula.herrera.aqua@gmail.com`) conserva su contraseña. Se puede ejecutar dos veces sin duplicar. Los correos de los 12 candidatos son `@example.com`: si se agenda una entrevista con ellos no le llega nada a una persona real.

2. **Ensayo completo:** postular una vez con `armando.lacas67@gmail.com` y confirmar que llegan la confirmación a Armando y el aviso "Nuevo postulante" a Paula. Si Google estuvo más de 7 días en modo Prueba, repetir `npm run google:autorizar` y actualizar `GOOGLE_REFRESH_TOKEN` en Vercel.
3. Dejar en el PC del presentador: el proyecto con `npm ci` hecho (para correr los tests y `db:ver`), el archivo [CV-Armando-Lacas.pdf](demo/CV-Armando-Lacas.pdf) a mano y las contraseñas de Paula y Camila.

**Pestañas abiertas al empezar:** portal (`/oportunidades`), panel con la sesión de Paula iniciada, Swagger (`/api/docs`), Gmail de Paula, Gmail de Armando, Google Calendar de Paula, el Table Editor de Supabase y una terminal en la carpeta del proyecto. Una ventana privada para el evaluador (Camila).

**Plan B sin internet:** `npm run build` y `npm run start:demo` en el PC (base local con los mismos casos; cuentas `@demo.cl`, contraseña `Aqua2026`). Los correos quedan en cola en vez de enviarse.

## 1. Mostrar el flujo

| Paso | Quién | Qué mostrar |
|---|---|---|
| 1 | Postulante (sin login) | Portal → buscar oferta → detalle → formulario. Provocar un error (teléfono mal escrito) para mostrar las validaciones, luego enviar con el CV de Armando y el correo `armando.lacas67@gmail.com` |
| 2 | Correo | En la bandeja del equipo llega "Nuevo postulante"; en la de Armando, la confirmación |
| 3 | Analista (`paula.herrera.aqua@gmail.com`) | Postulaciones → descargar CV → menú ⋯ → **Preguntas con IA según CV** (citan frases del CV y muestran qué requisitos no aparecen) → menú ⋯ → Considerar CV y avisar → botón «Crear solicitud» y asignar evaluador |
| 4 | Analista | Candidato → Ver carpeta y documentos → carpeta en Google Drive con el CV |
| 5 | Analista | Solicitud → fecha, hora, evaluador → Entrevista agendada → evento en Google Calendar e invitación a Armando |
| 6 | Evaluadora (`camila.rojas@demo.cl`, en la ventana privada) | Entrevista realizada → registrar evaluación → Informe enviado. Dashboard con Pendiente / En proceso / Finalizada |
| 7 | Cuentas | **Equipo**: crear una cuenta de evaluador con validaciones (contraseña débil, correo repetido). **Mi cuenta**: cambiar la contraseña |
| 8 | Seguridad | Ventana privada: la URL de descarga del CV pide sesión. Como evaluador, Postulaciones no está disponible (403) |

## 2. Mostrar la base de datos

En producción la base es **Supabase**: lo más visual es el **Table Editor** (tablas `usuarios`, `ofertas`, `postulaciones`, `archivos_cv`, `solicitudes`, `integracion_tareas`). Desde la terminal, con el `.env` apuntando a Supabase y sin detener nada:

```bash
npm run db:ver                 # todas las tablas con su cantidad de registros
npm run db:ver -- postulaciones   # columnas y últimos 5 registros de una tabla
npm run db:ver -- archivos_cv     # el CV aparece como "[archivo de N bytes]" (BYTEA)
npm run db:ver -- integracion_tareas  # cola de correos, Calendar y Drive con su estado
```

Las contraseñas aparecen como `[hash bcrypt oculto]`. Con la base local (sin `DATABASE_URL`) hay que detener el servidor antes de `db:ver`, porque la base embebida no admite dos procesos a la vez.

Tablas para explicar: `usuarios` y `sesiones` (acceso), `ofertas`, `candidatos`, `postulaciones`, `contenedores_cv` y `archivos_cv` (CV privado), `solicitudes`, `historial_etapas` y `evaluaciones` (proceso psicolaboral), `postulacion_seguimiento` (decisión del analista y aviso), `agenda_entrevistas` (horario y evento de Calendar), `drive_carpetas` y `drive_documentos` (expediente en Drive) e `integracion_tareas` (cola de correos/Calendar/Drive). Los scripts de creación están en `server/db/schema*.sql`.

## 3. Mostrar Swagger

1. Abrir `/api/docs`. Ejecutar **GET /publico/ofertas** sin sesión: 200, el portal es público. **GET /ofertas** (administración) sin sesión: **401**.
2. Ejecutar **GET /auth/perfil** sin sesión: **401**.
3. Ejecutar **POST /auth/login** con la cuenta de analista: el navegador guarda la cookie. Repetir **GET /auth/perfil**: 200.
4. **POST /ofertas** con un cuerpo inválido (sin cargo): **400** con el detalle del error.
5. Login como evaluador y llamar **GET /gestion/postulaciones**: **403** (solo analistas).
6. Mostrar **GET /gestion/postulaciones/{id}/preguntas**, el endpoint de la IA basada en el CV.
7. **POST /usuarios** con una contraseña corta: **400**; con un correo ya registrado: **409**.

## 4. Correr los tests

```bash
npm test                 # frontend (82) + backend (79)
npm run coverage         # mismo, con porcentaje de líneas (falla bajo 85%)
npm run test:e2e         # navegador real (Playwright) contra la app compilada
```

Resultados actuales: frontend 97,9% y backend 96,1% de líneas. Para explicar un test concreto: `server/unitarias.test.js` tiene una regla por prueba (ej. "login con contraseña incorrecta responde 401") y `src/flujo.test.jsx` simula a un usuario con Testing Library. Detalle en [PRUEBAS.md](PRUEBAS.md).

## 5. Explicar el JWT

**En simple:** al iniciar sesión el servidor entrega un "pase" firmado que el navegador guarda y muestra en cada petición. Si alguien lo altera, la firma no coincide y se rechaza. Además el servidor anota cada sesión en la base para poder anularla al cerrar sesión.

**En técnico** (`server/middleware/auth.js`):

1. `POST /api/auth/login` compara la contraseña con el hash **bcrypt** de `usuarios`.
2. Si es correcta, crea una fila en `sesiones` (UUID, usuario, vencimiento) y firma un **JWT HS256** con `sub` = id de usuario, `jti` = id de sesión, `iss`/`aud` = `aquachile` y vigencia de **8 horas**. La clave es `JWT_SECRET` (obligatoria de 32+ caracteres en producción).
3. El token va en la cookie **`aquachile_sesion`**: `HttpOnly` (JavaScript no puede leerla, protege contra XSS), `SameSite=Strict` y `Secure` en producción. React nunca ve el token.
4. En cada ruta privada, `verificarToken` valida firma, emisor, audiencia y vencimiento, y comprueba que la sesión siga activa en `sesiones`. Si falla responde **401**.
5. `soloRol('analista')` revisa el rol y responde **403** si no corresponde.
6. `POST /api/auth/logout` borra la sesión de la base, así el token queda inválido aunque no haya vencido. Al cambiar la contraseña (`PUT /api/auth/password`) se borran las demás sesiones del usuario.
7. Al recargar la página, React llama a `GET /api/auth/perfil` para restaurar la sesión.
8. Las cuentas se crean desde **Equipo** (`POST /api/usuarios`, solo analistas) o con `npm run usuario:crear`; no hay registro público de usuarios internos.

## 6. Explicar el backend

**En simple:** es un servidor Express que entrega la página React y una API. Cada petición pasa por controles (origen, sesión, rol, validación) antes de tocar la base de datos.

**En técnico:**

- En Vercel, `api/index.js` exporta la app Express como función serverless y React compilado se sirve como sitio estático (`vercel.json`). En un PC, `server/index.js` levanta todo en el puerto 3001.
- `server/app.js` monta los *middleware*: cabeceras de seguridad, `verificarOrigen` (rechaza escrituras desde otro sitio), JSON con límite de tamaño y el manejo central de errores.
- `server/routes/` tiene una ruta por recurso: `auth`, `ofertas`, `postulaciones` (con **multer** para el PDF de hasta 4 MB), `candidatos`, `solicitudes`, `documentos`, `usuarios`.
- Las validaciones de datos se comparten con el frontend (`src/utils/`), así el mismo formulario valida en el navegador y en el servidor.
- `server/db.js` usa PostgreSQL: Supabase con `DATABASE_URL` (producción) o embebido (PGlite) en un PC sin esa variable. Consultas parametrizadas (`$1`, `$2`) para evitar inyección SQL.
- Los CV se guardan como `BYTEA` en `archivos_cv` y solo se descargan con sesión de analista.
- Correos, Calendar y Drive no se llaman directamente: se guarda una tarea en `integracion_tareas` (patrón *outbox*) y un procesador la envía con reintentos. Si Google falla, la postulación no se pierde.
- `server/modeloEntrevista.js` es la IA local: lee el texto del CV (`server/services/textoPdf.js`), lo compara con los requisitos de la oferta y propone preguntas. No decide nada, el analista revisa.
- `server/openapi.js` describe la API para Swagger.

## Preguntas frecuentes

- **¿Dónde está desplegado?** En Vercel: React como sitio estático y la API Express como función serverless, con la base en Supabase. Ver [DESPLIEGUE-VERCEL.md](DESPLIEGUE-VERCEL.md).
- **¿Cómo se envían los correos si Vercel no tiene un servidor encendido siempre?** Las tareas quedan en la tabla `integracion_tareas` y se procesan al terminar cada petición; un Cron diario de Vercel revisa lo pendiente.
- **¿Por qué el CV máximo es 4 MB?** Vercel acepta peticiones de hasta 4,5 MB.
- **¿La IA usa ChatGPT u otro servicio?** No. Es un modelo local, el CV no sale del servidor.
- **¿Por qué la cookie y no localStorage?** Porque una cookie `HttpOnly` no puede ser robada por un script malicioso.
- **¿Qué pasa si se cae Gmail?** La tarea queda en la cola con estado fallido y se puede reintentar desde el panel.
