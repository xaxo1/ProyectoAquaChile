# Correo, calendario y expediente de candidatos

## Uso desde la app

| Acción | Resultado |
|---|---|
| Enviar una postulación con un CV válido | Se guarda el folio y el PDF y se pone en cola un correo que confirma la recepción de ambos |
| Postulaciones → Considerar CV y avisar → Confirmar aviso | Se registra la decisión del analista y se envía al postulante un correo indicando que el equipo lo contactará |
| Solicitud → guardar fecha, hora, duración y evaluador → Entrevista agendada | Google Calendar invita al postulante, al evaluador y al analista que configuró el horario |
| Editar el horario de una entrevista agendada | Se actualiza el mismo evento y se avisa a los invitados |
| Volver de Entrevista agendada a Evaluación recibida | Se cancela la convocatoria de Google Calendar |
| Marcar una evaluación como Informe enviado | Se notifica al analista cuando su nombre coincide con una cuenta interna |
| Candidato → Ver carpeta y documentos | El analista puede preparar la carpeta de Drive, revisar el CV y adjuntar PDF adicionales de hasta 5 MB |

El expediente genera una carpeta por ID de candidato. Los candidatos nuevos y sus CV quedan en cola automáticamente. En fichas anteriores, **Sincronizar carpeta y CV** registra los archivos existentes para su copia. Los documentos siguen disponibles en el panel privado. Las observaciones de evaluación quedan en el sistema y el equipo decide qué informes PDF adjuntar.

Los estados en el panel distinguen los avisos en cola, procesándose, aceptados por el proveedor o fallidos. Un correo **Aceptado por Resend** significa que el proveedor aceptó la petición de envío. La pantalla permite reintentar operaciones fallidas y ver el enlace de un evento o una carpeta ya sincronizados.

## Activación para pruebas con cuentas reales

Guarda las variables en el archivo `.env`, al lado de `package.json`. Inicia con `npm run build` y `npm start`. El modo `npm run start:demo` permite usar todo el flujo con las tareas en cola y mantiene los servicios externos desactivados.

### Resend

- Verifica el dominio del remitente en la cuenta de Resend y crea una clave para el envío.
- Configura `RESEND_API_KEY` y `RESEND_FROM_EMAIL`. Usa un remitente del dominio verificado.
- Prueba la postulación y el aviso de contacto con una dirección que tu equipo controle. La app registra cada operación una sola vez y reutiliza la clave de idempotencia en reintentos.

[API de envío de Resend](https://resend.com/docs/api-reference/emails/send-email) · [Idempotencia de Resend](https://resend.com/changelog/idempotency-keys)

### Google Calendar y Drive

1. En el proyecto de Google Cloud del equipo, habilita Google Calendar API y Google Drive API. Crea un cliente OAuth de tipo **Aplicación web** con el URI de redirección autorizado `http://127.0.0.1:43175/google/callback`.
2. Guarda `GOOGLE_CLIENT_ID` y `GOOGLE_CLIENT_SECRET` en `.env`. Indica un calendario editable con `GOOGLE_CALENDAR_ID` (por ejemplo, `primary`) y fija `GOOGLE_CALENDAR_TIME_ZONE=America/Santiago` o la zona del equipo.
3. Ejecuta `npm run google:autorizar`, abre el enlace que muestra la terminal y autoriza con la cuenta que administrará los eventos y documentos. El asistente guarda `GOOGLE_REFRESH_TOKEN` directamente en el archivo local. Usa una cuenta que tenga acceso al calendario durante toda la demo.
4. Por defecto las carpetas se crean en el Drive de esa cuenta. `GOOGLE_DRIVE_PARENT_ID` es opcional y debe apuntar a una carpeta privada accesible a la app con su permiso `drive.file`. La API conserva los permisos de Google y crea los expedientes sin publicar sus enlaces.

Para la demo, usa exclusivamente datos ficticios y direcciones de prueba controladas por el equipo. El evento lleva el cargo, la fecha, la duración y las direcciones de invitados. Los CV quedan fuera de los correos y eventos de calendario.

Para activar solo Calendar, habilita Google Calendar API y ejecuta `npm run google:autorizar -- --solo-calendario`. Puedes pasar el cliente OAuth descargado con `--credenciales "ruta al JSON"`. El asistente pide acceso a eventos y guarda el token de Calendar separado de Drive. Si falta el ID del calendario, configura el calendario principal de la cuenta.

[OAuth para servidor](https://developers.google.com/identity/protocols/oauth2/web-server) · [Invitaciones de Calendar](https://developers.google.com/workspace/calendar/api/guides/create-events) · [Permisos de Drive](https://developers.google.com/workspace/drive/api/guides/api-specific-auth)

### Supabase existente

El servicio de conexión está en `server/services/supabase.js`. Configura `DATABASE_URL` con el Session pooler del proyecto activo de Supabase, SSL verificado y el certificado raíz correspondiente. El mismo comando `npm run db:init` agrega los grupos de tablas faltantes y conserva los grupos que ya existen. Las cinco tablas históricas conservan datos, permisos, restricciones, triggers e índices. La aplicación seguirá usando la base local mientras `DATABASE_URL` esté ausente.

## Pruebas

`npm run test:backend` verifica el flujo HTTP contra PostgreSQL embebido y adaptadores simulados. Incluye confirmación, reintentos, subida del CV y documentos a la misma carpeta, destinatarios de Calendar, reprogramación y cancelación. `npm run test:e2e` verifica el flujo del navegador en modo demo con operaciones duraderas en cola. La entrega efectiva de proveedores externos se valida con las cuentas del equipo después de activarlas.
