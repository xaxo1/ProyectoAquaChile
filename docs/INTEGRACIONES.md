# Correo, calendario y expediente de candidatos

## Uso desde la app

| Acción | Resultado |
|---|---|
| Enviar una postulación con un CV válido | Se guarda el folio y el PDF. Se pone en cola un correo de confirmación al postulante y un **aviso de nuevo postulante** al correo del equipo (`CORREO_EQUIPO`) |
| Postulaciones → menú ⋯ de la fila → Considerar CV y avisar → Confirmar aviso | Se registra la decisión del analista y se envía al postulante un correo indicando que el equipo lo contactará |
| Solicitud → guardar fecha, hora, duración y evaluador → Entrevista agendada | Google Calendar crea el evento **con enlace de Google Meet** e invita al postulante y al correo del equipo (`CORREO_EQUIPO`). Sin esa variable invita al evaluador y al analista. El enlace de Meet, la URL del evento, su identificador y el estado quedan guardados en `agenda_entrevistas` y se ven en la solicitud («Unirse a Google Meet») |
| Solicitud → cambiar fecha u hora con la entrevista ya agendada | Se reprograma el mismo evento (PATCH) y se avisa a los invitados; **el enlace de Meet se mantiene** porque la solicitud de reunión usa el identificador del evento |
| Postulaciones → menú ⋯ de la fila → **Preguntas con IA según CV** | Lee el texto del CV en PDF y propone preguntas basadas en la experiencia del postulante en relación con la oferta (ver [INTEGRACION.md](INTEGRACION.md#modelo-de-ia)) |
| Editar el horario de una entrevista agendada | Se actualiza el mismo evento y se avisa a los invitados |
| Volver de Entrevista agendada a Evaluación recibida | Se cancela la convocatoria de Google Calendar |
| Marcar una evaluación como Informe enviado | Se notifica al analista cuando su nombre coincide con una cuenta interna |
| Candidato → Ver carpeta y documentos | El analista puede preparar la carpeta de Drive, revisar el CV y adjuntar PDF adicionales de hasta 4 MB |

El expediente genera una carpeta por ID de candidato. Los candidatos nuevos y sus CV quedan en cola automáticamente. En fichas anteriores, **Sincronizar carpeta y CV** registra los archivos existentes para su copia. Los documentos siguen disponibles en el panel privado. Las observaciones de evaluación quedan en el sistema y el equipo decide qué informes PDF adjuntar.

Los estados en el panel distinguen los avisos en cola, procesándose, aceptados por el proveedor o fallidos. Un correo **Enviado** significa que el proveedor (Gmail o Resend, según se muestre en la pantalla) aceptó la petición de envío. La pantalla permite reintentar operaciones fallidas y ver el enlace de un evento o una carpeta ya sincronizados.

## Activación para pruebas con cuentas reales

Guarda las variables en el archivo `.env`, al lado de `package.json`. Inicia con `npm run build` y `npm start`. El modo de datos de prueba (`npm run start:demo`) deja las tareas en cola y mantiene los servicios externos desactivados.

### Configuración recomendada: cuentas Gmail ficticias del equipo

El equipo usa dos cuentas Gmail propias: una como casilla de reclutamiento y otra para hacer postulaciones de prueba. **Las contraseñas no se escriben en el código, en `.env` ni en documentos**: la app usa OAuth y solo guarda un token de autorización revocable.

| Cuenta | Uso |
|---|---|
| `paula.herrera.aqua@gmail.com` | **Cuenta del equipo / agenda de entrevistas.** Envía los correos (Gmail), recibe el aviso de cada nuevo postulante, es dueña del calendario donde se agendan las entrevistas y del Drive con los expedientes |
| `armando.lacas67@gmail.com` | **Postulante de prueba.** Se usa como correo en el formulario público para recibir la confirmación y la invitación a la entrevista |

**1. Proyecto en Google Cloud** (iniciar sesión en [console.cloud.google.com](https://console.cloud.google.com) con `paula.herrera.aqua@gmail.com`)

1. Crea un proyecto, por ejemplo `AquaChile Reclutamiento`.
2. En **APIs y servicios → Biblioteca** habilita **Google Calendar API**, **Google Drive API** y **Gmail API**.
3. En **Pantalla de consentimiento OAuth** (Google Auth Platform) elige tipo **Externo**, nombre de app `AquaChile`, deja la app en modo **Prueba** y agrega como **usuario de prueba** a `paula.herrera.aqua@gmail.com`, la única cuenta que autoriza la app. Los postulantes como `armando.lacas67@gmail.com` solo reciben correos e invitaciones, así que no necesitan estar en la lista.
4. En **Credenciales → Crear credenciales → ID de cliente OAuth**, tipo **Aplicación web**, con el URI de redirección autorizado `http://127.0.0.1:43175/google/callback`. Copia el ID y el secreto.

**2. Archivo `.env`** (al lado de `package.json`, copiado desde `.env.example`)

```bash
GOOGLE_CLIENT_ID=...apps.googleusercontent.com
GOOGLE_CLIENT_SECRET=...
GOOGLE_CALENDAR_ID=primary
GOOGLE_CALENDAR_TIME_ZONE=America/Santiago
```

**3. Autorización**

```bash
npm run google:autorizar
```

Abre el enlace que muestra la terminal, entra con `paula.herrera.aqua@gmail.com` y acepta los permisos (Calendar, Drive y enviar correos con Gmail). Como la app está en modo Prueba, Google muestra el aviso "Google no verificó esta app": elige **Continuar**. El asistente guarda en `.env`:

- `GOOGLE_REFRESH_TOKEN` (token de autorización),
- `GMAIL_REMITENTE=paula.herrera.aqua@gmail.com` (desde qué cuenta se envían los correos),
- `CORREO_EQUIPO=paula.herrera.aqua@gmail.com` (dónde llegan los avisos de nuevos postulantes y quién se invita a las entrevistas). Puedes cambiarlo a mano por otra casilla del equipo.

**4. Iniciar con integraciones activas**

```bash
npm run build
npm start
```

Usa `npm start` (no `start:demo`, que desactiva los servicios externos). Si es una instalación nueva, crea antes la cuenta de analista con `npm run usuario:crear`; se recomienda usar `paula.herrera.aqua@gmail.com` como correo de esa cuenta.

**5. Recorrido para evidenciar los procesos**

1. Portal público → postular a una oferta con el correo `armando.lacas67@gmail.com` y el CV [CV-Armando-Lacas.pdf](demo/CV-Armando-Lacas.pdf).
2. En `paula.herrera.aqua@gmail.com` llega **"Nuevo postulante: … | AquaChile"** con el enlace al panel. En `armando.lacas67@gmail.com` llega la confirmación de recepción.
3. Panel → Postulaciones → menú ⋯ de la fila → **Preguntas con IA según CV**: preguntas a partir del CV de Armando.
4. Candidato → **Ver carpeta y documentos** → preparar carpeta: aparece en Google Drive de la cuenta del equipo con el CV.
5. Solicitud → fecha, hora y evaluador → **Entrevista agendada**: el evento queda en Google Calendar del equipo con su enlace de Meet, Armando recibe la invitación y la solicitud muestra el botón «Unirse a Google Meet».

> El token de una app OAuth en modo **Prueba** vence a los 7 días. Para uso permanente, publica la app en **Google Auth Platform → Público → Publicar app** (en producción el token no vence por tiempo). Mientras siga en modo Prueba, si los envíos fallan con `invalid_grant`, vuelve a ejecutar `npm run google:autorizar`.

Para activar solo Calendar puedes usar `npm run google:autorizar -- --solo-calendario`. También puedes pasar el cliente OAuth descargado con `--credenciales "ruta al JSON"`. `GOOGLE_DRIVE_PARENT_ID` es opcional y debe apuntar a una carpeta accesible con el permiso `drive.file`.

Los CV quedan fuera de los correos y eventos de calendario: el aviso al equipo solo trae nombre, correo, teléfono, cargo y el enlace al panel.

[OAuth para servidor](https://developers.google.com/identity/protocols/oauth2/web-server) · [Envío con Gmail API](https://developers.google.com/workspace/gmail/api/guides/sending) · [Invitaciones de Calendar](https://developers.google.com/workspace/calendar/api/guides/create-events) · [Permisos de Drive](https://developers.google.com/workspace/drive/api/guides/api-specific-auth)

### Alternativa: Resend

Si se configuran `RESEND_API_KEY` y `RESEND_FROM_EMAIL` (remitente de un dominio verificado en Resend), los correos se envían por Resend en lugar de Gmail. La app registra cada operación una sola vez y reutiliza la clave de idempotencia en reintentos.

[API de envío de Resend](https://resend.com/docs/api-reference/emails/send-email) · [Idempotencia de Resend](https://resend.com/changelog/idempotency-keys)

### Supabase existente

El servicio de conexión está en `server/services/supabase.js`. Configura `DATABASE_URL` con el Transaction pooler (puerto 6543) del proyecto activo de Supabase, el mismo que usa Vercel, SSL verificado y el certificado raíz correspondiente. El mismo comando `npm run db:init` agrega los grupos de tablas faltantes y conserva los grupos que ya existen. Las cinco tablas históricas conservan datos, permisos, restricciones, triggers e índices. La aplicación seguirá usando la base local mientras `DATABASE_URL` esté ausente.

## Pruebas

`npm run test:backend` verifica el flujo HTTP contra PostgreSQL embebido y adaptadores simulados. Incluye confirmación, aviso al equipo, envío por Gmail API, reintentos, subida del CV y documentos a la misma carpeta, destinatarios de Calendar, reprogramación y cancelación. `npm run test:e2e` verifica el flujo del navegador con una base temporal de prueba y operaciones duraderas en cola. La entrega efectiva de proveedores externos se valida con las cuentas del equipo después de activarlas.
