# Documento técnico de integración

**Proyecto** AquaChile · Reclutamiento y Selección  
**Asignatura** DSY1104 Desarrollo Full Stack II  
**Versión** 1.0 · Evaluación parcial 3

## Arquitectura

```mermaid
flowchart LR
  navegador["React 18 + Bootstrap 5"] -->|"HTTP de mismo origen"| api["Express 5 · monolito"]
  api --> sql[("PostgreSQL")]
  api --> modelo["Modelo local TF-IDF"]
  api --> docs["Swagger UI y OpenAPI"]
  api --> cola["Cola persistente de correo, Calendar y Drive"]
  sql --> cv["Contenedores privados y CV BYTEA"]
```

Vite compila React y Express sirve `dist/` junto con `/api`. En desarrollo el proxy de Vite reenvía `/api` a Express. La API gestiona la persistencia, las reglas de permisos y las transiciones. El estado de React se alimenta de HTTP. Las validaciones de formato comunes se importan desde `src/utils/`.

PGlite ejecuta PostgreSQL embebido en la instalación local y almacena sus archivos en `.data/postgresql`. Cuando se configura `DATABASE_URL`, el adaptador usa un pool `pg` con PostgreSQL externo. El esquema de SQL es el mismo. La base embebida admite un solo proceso servidor por directorio de datos.

## Modelo y persistencia

```mermaid
erDiagram
  USUARIOS ||--o{ SESIONES : autoriza
  USUARIOS o|--o{ SOLICITUDES : responsable
  CANDIDATOS ||--o{ SOLICITUDES : origina
  CANDIDATOS ||--o{ POSTULACIONES : registra
  OFERTAS ||--o{ POSTULACIONES : recibe
  POSTULACIONES o|--o| SOLICITUDES : vincula
  POSTULACIONES ||--|| CONTENEDORES_CV : crea
  CONTENEDORES_CV ||--|| ARCHIVOS_CV : guarda
  SOLICITUDES ||--o{ HISTORIAL_ETAPAS : registra
  SOLICITUDES ||--o| EVALUACIONES : genera
```

- **Ofertas.** Un borrador se hace visible al publicar. La fecha se asigna al publicar y se actualiza al republicar. La eliminación se admite para ofertas despublicadas sin postulaciones. Los cupos describen la vacante y se mantienen como dato informativo.
- **Postulaciones.** La oferta debe estar publicada en la transacción de alta. El cargo, la familia y la ubicación se toman de la oferta. Un mismo correo normalizado puede postular una vez a cada oferta. La transacción guarda candidato, postulación, contenedor y archivo de forma conjunta.
- **CV.** El contenedor persistente tiene un nombre formado con el nombre normalizado del postulante y un UUID. Su archivo está en `archivos_cv` con la referencia al contenedor y bytes `BYTEA`. La API impone un único adjunto PDF de hasta 4 MB y valida extensión, tipo informado y firma al comienzo del archivo. El CV se entrega como descarga y la respuesta usa `Cache-Control: no-store` y `nosniff`.
- **Solicitudes.** Desde Postulaciones, el analista vincula una solicitud a un folio. La fila de la postulación se bloquea durante la operación y una repetición devuelve la solicitud existente. La misma transacción guarda el historial inicial. Las solicitudes internas también registran su etapa inicial de forma atómica.
- **Etapas.** Recibida corresponde a Pendiente. Agendada y Realizada corresponden a En proceso. Informe enviado corresponde a Finalizada. Para agendar debe existir responsable y fecha. Para enviar el informe debe existir evaluación. El avance es de una etapa a la vez.
- **Integridad.** Las tablas nuevas que dependen entre sí mantienen claves foráneas. Cuando apuntan a tablas de la versión anterior, la API valida la referencia y escribe dentro de la misma transacción. Esto permite ampliar una instalación existente sin modificar sus restricciones ni triggers. Las transacciones de cambio de etapa mantienen la solicitud, el historial y el estado de la evaluación consistentes.

## API y sesiones

| Familia | Operaciones |
|---|---|
| `/api/publico/ofertas` | Listado publicado con `q` y `categoria`, y detalle por ID |
| `/api/postulaciones` | Alta pública multipart con folio |
| `/api/auth` | Login, perfil y logout |
| `/api/ofertas` | CRUD, publicación y sugerencias de entrevista para el analista |
| `/api/gestion/postulaciones` | Consulta, descarga y creación de solicitud para el analista |
| `/api/candidatos` | Listado, detalle, creación y edición interna |
| `/api/solicitudes` | Listado, detalle, evaluaciones, alta, asignación y etapas |
| `/api/usuarios/evaluadores` | Catálogo de profesionales para asignar |
| `/api/salud` | Consulta efectiva a PostgreSQL |

OpenAPI está en `/api/openapi.json`. Swagger UI está en `/api/docs` e incluye parámetros, cuerpos de ejemplo y respuestas de validación y autorización. En Swagger, ejecuta el login usando una cuenta ficticia y realiza las peticiones en la misma pestaña para reutilizar la cookie.

El JWT HS256 dura ocho horas y contiene el identificador de usuario y el UUID de sesión. La cookie es `HttpOnly`, `SameSite=Strict` y en HTTPS de producción incluye `Secure`. Express valida firma, emisor, audiencia, vigencia y sesión activa en PostgreSQL. React restaura la sesión con `GET /api/auth/perfil` y el cierre revoca la sesión en PostgreSQL. Las contraseñas se guardan como hashes bcrypt.

Las escrituras rechazan orígenes ajenos. Los permisos de analista se verifican en la ruta y en la API. El evaluador responsable puede registrar su evaluación y transitar etapas de su caso. El analista asigna profesional y fecha. La inicialización aplica RLS a las tablas que crea y conserva la configuración de seguridad de las tablas preexistentes. El servidor usa una conexión cuyo rol es propietario de las tablas.

## Modelo de IA

La función de **preguntas para la entrevista** usa un modelo local de similitud de texto. Al iniciar, obtiene pesos TF-IDF a partir de diez ejemplos sintéticos agrupados en cinco competencias. Al consultar una oferta, el modelo compara por similitud coseno el texto del cargo, descripción, funciones y requisitos con los perfiles. Entrega hasta tres preguntas sugeridas con los términos que influyeron en la coincidencia. Con texto fuera del vocabulario entrega una pregunta general.

El vocabulario pequeño y la ausencia de equivalencias semánticas limitan la identificación de sinónimos. El analista revisa y adapta las preguntas.

### Preguntas según el CV del postulante

En **Postulaciones → menú ⋯ → Preguntas con IA según CV** (`GET /api/gestion/postulaciones/{id}/preguntas`, solo analistas) el modelo usa además el CV del postulante:

1. `server/services/textoPdf.js` extrae el texto del PDF guardado en `archivos_cv` sin dependencias externas (flujos Flate, ASCII85/ASCIIHex, objetos comprimidos y tablas ToUnicode de las fuentes).
2. `sugerirPreguntasConCv` obtiene los términos de la oferta con peso (requisitos ×3, cargo y funciones ×2, descripción ×1), los normaliza (sin tildes, raíz de 6 letras) y busca cada uno en las frases del CV. Se omiten datos de contacto.
3. Entrega una **coincidencia orientativa** (porcentaje de términos de la oferta presentes en el CV), los términos encontrados y faltantes, y preguntas de cuatro tipos: *experiencia* (cita textual del CV: «En tu CV indicas: … ¿Qué hiciste tú personalmente…?»), *competencia* (la competencia del modelo TF-IDF más cercana), *brecha* (requisitos de la oferta que el CV no menciona) y *oferta* (complemento general).
4. Si el PDF no contiene texto (por ejemplo, un CV escaneado), avisa al analista y entrega solo preguntas de la oferta.

El modelo trabaja dentro del servidor, el CV no se envía a servicios externos, y no modifica postulaciones, estados ni resultados. El porcentaje no es un puntaje de selección y la revisión humana es obligatoria.

## Ejecución y despliegue

**Producción: Vercel + Supabase.** React compilado se publica como sitio estático y la API Express corre como función serverless (`api/index.js`, configurada en `vercel.json`) conectada a Supabase por el Transaction pooler con TLS verificado (`DATABASE_CA_CERT`). Las tareas de correo, Calendar y Drive se procesan al terminar cada petición (`waitUntil`) y con un Vercel Cron diario de respaldo protegido con `CRON_SECRET`. Detrás del proxy de Vercel se confía en `X-Forwarded-Proto` para validar el origen HTTPS. El límite de CV y documentos es 4 MB por el máximo de 4,5 MB por petición de Vercel. Pasos completos en [DESPLIEGUE-VERCEL.md](DESPLIEGUE-VERCEL.md).

El paquete de la función se verificó con el mismo rastreador de archivos de Vercel (`@vercel/nft`): incluye solo `api/`, `server/`, las validaciones compartidas de `src/` y sus dependencias (6 MB), excluye `dist/` y la base embebida, y se probó contra PostgreSQL 16 con el recorrido login → cuentas → oferta → postulación con CV → preguntas de IA → descarga del CV.

**Servidor local.** La misma app funciona en un PC: `npm ci`, `npm run configurar` (genera `JWT_SECRET`), `npm run build`, `npm run usuario:crear` (primera cuenta de analista) y `npm start`. Sin `DATABASE_URL` usa PostgreSQL embebido en `.data/`. Se verificó en Windows con Node.js 24 y en Linux con Node.js 22. `npm run start:demo` queda solo para pruebas, con cuentas y casos ficticios.

En ambos casos las cuentas siguientes las crea un analista desde **Equipo** y cada persona cambia su contraseña en **Mi cuenta**.

Para una instalación alojada configura un servicio Node.js con HTTPS y PostgreSQL externo. Usa `npm ci && npm run build` como compilación y `npm start` como inicio. Provisión de una cuenta interna y acceso a la base se administran fuera del portal público. Antes de alojar la versión, valida límites de base, almacenamiento y peticiones del proveedor elegido.

| Variable | Uso |
|---|---|
| `PORT` | Puerto HTTP. Predeterminado 3001 |
| `HOST` | Interfaz de escucha. `127.0.0.1` por defecto; `0.0.0.0` para aceptar conexiones de la red |
| `DATABASE_URL` | Conexión PostgreSQL externa. Usar TLS verificado en hosting |
| `DB_LOCAL_DIR` | Directorio persistente de PostgreSQL embebido |
| `JWT_SECRET` | Clave privada aleatoria de 32 caracteres o más. La genera `npm run configurar` |
| `APP_ORIGIN` | Origen HTTPS exacto visible por el navegador detrás de un proxy |
| `NODE_ENV` | Con `production`, exige PostgreSQL externo, clave JWT y cookie segura. Vercel lo define solo |
| `DATABASE_CA_CERT` | Certificado raíz de Supabase en texto (Vercel). Reemplaza a `sslrootcert` en la URL |
| `CRON_SECRET` | Clave de la llamada diaria de Vercel Cron a `/api/integraciones/procesar` |
| `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET`, `GOOGLE_REFRESH_TOKEN` | Cliente OAuth y autorización de Calendar, Drive y Gmail (`npm run google:autorizar`) |
| `GMAIL_REMITENTE` | Cuenta Gmail que envía los correos. La completa `npm run google:autorizar` |
| `CORREO_EQUIPO` | Casilla del equipo: recibe el aviso de cada nuevo postulante y se invita a las entrevistas |
| `RESEND_API_KEY`, `RESEND_FROM_EMAIL` | Alternativa a Gmail para el envío de correos |

El ZIP excluye `.env`, datos en ejecución y dependencias. Para copiar evidencia de contribuciones utiliza el historial real del [repositorio del equipo](https://github.com/xaxo1/ProyectoAquaChile). Las pruebas entregadas verifican PostgreSQL embebido con disco. También se verificó la conexión TLS a PostgreSQL en Supabase desde la copia local. La puesta en marcha evaluada corresponde al servidor local.

### Actualizar una instalación existente

Con el esquema original completo, la inicialización agrega las tablas faltantes de `schema-ea3.sql` y `schema-integraciones.sql`. La primera extensión contiene sesiones, ofertas, postulaciones, contenedores y archivos de CV. La segunda contiene los estados de seguimiento, el horario de entrevista, el expediente de Drive y una cola para los proveedores externos. Las cinco tablas originales conservan sus datos, restricciones, índices, triggers y políticas. En una base vacía se ejecuta primero `schema.sql`.

La conexión externa se configura en `server/services/supabase.js` mediante `DATABASE_URL`, el host del Transaction pooler (puerto 6543), `sslmode=verify-full` y el certificado raíz mediante `sslrootcert`. [Configuración de proveedores y operaciones del equipo](INTEGRACIONES.md)

## Referencias

- [API de PGlite](https://pglite.dev/docs/api)
- [Autenticación por cookie en OpenAPI](https://swagger.io/docs/specification/v3_0/authentication/cookie-authentication/)
