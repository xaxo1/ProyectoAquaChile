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

PGlite ejecuta PostgreSQL embebido en la demo local y almacena sus archivos en `.data/postgresql`. Cuando se configura `DATABASE_URL`, el adaptador usa un pool `pg` con PostgreSQL externo. El esquema de SQL es el mismo. La demo local se ejecuta como un solo proceso servidor por directorio de datos.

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
- **CV.** El contenedor persistente tiene un nombre formado con el nombre normalizado del postulante y un UUID. Su archivo está en `archivos_cv` con la referencia al contenedor y bytes `BYTEA`. La API impone un único adjunto PDF de hasta 5 MiB y valida extensión, tipo informado y firma al comienzo del archivo. El CV se entrega como descarga y la respuesta usa `Cache-Control: no-store` y `nosniff`.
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

OpenAPI está en `/api/openapi.json`. Swagger UI está en `/api/docs/` e incluye parámetros, cuerpos de ejemplo y respuestas de validación y autorización. En Swagger, ejecuta el login usando una cuenta ficticia y realiza las peticiones en la misma pestaña para reutilizar la cookie.

El JWT HS256 dura ocho horas y contiene el identificador de usuario y el UUID de sesión. La cookie es `HttpOnly`, `SameSite=Strict` y en HTTPS de producción incluye `Secure`. Express valida firma, emisor, audiencia, vigencia y sesión activa en PostgreSQL. React restaura la sesión con `GET /api/auth/perfil` y el cierre revoca la sesión en PostgreSQL. Las contraseñas se guardan como hashes bcrypt.

Las escrituras rechazan orígenes ajenos. Los permisos de analista se verifican en la ruta y en la API. El evaluador responsable puede registrar su evaluación y transitar etapas de su caso. El analista asigna profesional y fecha. La inicialización aplica RLS a las tablas que crea y conserva la configuración de seguridad de las tablas preexistentes. El servidor usa una conexión cuyo rol es propietario de las tablas.

## Modelo de IA

La función de **preguntas para la entrevista** usa un modelo local de similitud de texto. Al iniciar, obtiene pesos TF-IDF a partir de diez ejemplos sintéticos agrupados en cinco competencias. Al consultar una oferta, el modelo compara por similitud coseno el texto del cargo, descripción, funciones y requisitos con los perfiles. Entrega hasta tres preguntas sugeridas con los términos que influyeron en la coincidencia. Con texto fuera del vocabulario entrega una pregunta general.

El vocabulario pequeño y la ausencia de equivalencias semánticas limitan la identificación de sinónimos. El analista revisa y adapta las preguntas. El modelo funciona con la oferta, evita enviar información fuera del servidor y carece de acciones sobre postulaciones, estados o resultados de evaluación.

## Ejecución y despliegue

Para la demostración usa `npm ci`, `npm run build` y `npm run start:demo`. Se verificó en Windows con Node.js 24. La demo es local y persistente. Se eligió esta modalidad para reproducir la evaluación con datos ficticios sin depender de una cuenta de hosting ni publicar la versión de revisión.

Para una instalación alojada configura un servicio Node.js con HTTPS y PostgreSQL externo. Usa `npm ci && npm run build` como compilación y `npm start` como inicio. Provisión de una cuenta interna y acceso a la base se administran fuera del portal público. Antes de alojar la versión, valida límites de base, almacenamiento y peticiones del proveedor elegido.

| Variable | Uso |
|---|---|
| `PORT` | Puerto HTTP. Predeterminado 3001 |
| `HOST` | Interfaz de escucha. Local por defecto en demo |
| `DATABASE_URL` | Conexión PostgreSQL externa. Usar TLS verificado en hosting |
| `DB_LOCAL_DIR` | Directorio persistente de PostgreSQL embebido |
| `JWT_SECRET` | Clave privada aleatoria de 32 caracteres o más en producción |
| `APP_ORIGIN` | Origen HTTPS exacto visible por el navegador detrás de un proxy |
| `NODE_ENV` | Con `production`, exige PostgreSQL externo, clave JWT y cookie segura |

El ZIP excluye `.env`, datos en ejecución y dependencias. Para copiar evidencia de contribuciones utiliza el historial real del [repositorio del equipo](https://github.com/xaxo1/ProyectoAquaChile). Las pruebas entregadas verifican PostgreSQL embebido con disco. También se verificó la conexión TLS a PostgreSQL en Supabase desde la copia local. La puesta en marcha evaluada corresponde al servidor local.

### Actualizar una instalación existente

Con el esquema original completo, la inicialización agrega las tablas faltantes de `schema-ea3.sql` y `schema-integraciones.sql`. La primera extensión contiene sesiones, ofertas, postulaciones, contenedores y archivos de CV. La segunda contiene los estados de seguimiento, el horario de entrevista, el expediente de Drive y una cola para los proveedores externos. Las cinco tablas originales conservan sus datos, restricciones, índices, triggers y políticas. En una base vacía se ejecuta primero `schema.sql`.

La conexión externa se configura en `server/services/supabase.js` mediante `DATABASE_URL`, el host del Session pooler, `sslmode=verify-full` y el certificado raíz mediante `sslrootcert`. [Configuración de proveedores y operaciones del equipo](INTEGRACIONES.md)

## Referencias

- [API de PGlite](https://pglite.dev/docs/api)
- [Autenticación por cookie en OpenAPI](https://swagger.io/docs/specification/v3_0/authentication/cookie-authentication/)
