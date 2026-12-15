# Guion de presentación · 20 minutos

Preparación del día anterior, comandos y explicaciones en detalle: [GUIA-PRESENTACION.md](GUIA-PRESENTACION.md). Los datos de presentación se cargan con `npm run datos:presentacion` (12 candidatos en todas las etapas, 7 evaluaciones, 5 ofertas y las cuentas del equipo).

| Minuto | Bloque | Qué se muestra | Qué se dice |
|---|---|---|---|
| 0 a 2 | Contexto | Panel de Paula ya abierto: indicadores, etapas, resultados y carga de evaluadores | El problema de AquaChile: seguir postulantes y evaluaciones psicolaborales en un solo lugar. Arquitectura: React + Express + Supabase, desplegado en Vercel |
| 2 a 6 | **Flujo del postulante** | Portal → buscar "supervisor" → oferta **Supervisor de producción** → Postular. Escribir un teléfono malo y enviar (aparece la validación). Corregir, adjuntar el CV de Armando con `armando.lacas67@gmail.com` → "Postulación recibida" | No hay que crear cuenta para postular. Las mismas validaciones se aplican en el navegador y en el servidor. El CV queda privado |
| 6 a 10 | **Flujo del analista** | Gmail de Paula: llegó "Nuevo postulante". Gmail de Armando: confirmación. Panel → Postulaciones → menú ⋯ de la fila → **Preguntas con IA según CV**: citas del CV, coincidencia y "licencia de conducir" como requisito ausente → Crear solicitud → asignar a Camila con fecha y hora → Entrevista agendada → la solicitud muestra **Unirse a Google Meet** → Google Calendar de Paula (evento con Meet) e invitación en el Gmail de Armando. Candidato → carpeta en Drive. Ofertas → menú ⋯ → **Cerrar oferta** (falta de cupos) → desaparece del portal | La IA es local y no decide: sugiere preguntas a partir del CV y de los requisitos. Correos, Calendar y Drive se envían desde la cola `integracion_tareas` |
| 10 a 12 | **Flujo del evaluador** | Ventana privada: **Ingresar con cuenta corporativa** (simulación de Entra ID) con el correo de Camila. Se abre su **tutorial guiado** de 5 pasos (omitir). No tiene Ofertas, Postulaciones ni Equipo en el menú y solo puede evaluar los casos asignados a ella. Mover a Entrevista realizada → registrar evaluación → Informe enviado. Volver al panel de Paula: cambian los indicadores | Permisos por rol en la interfaz y en la API (403). El rol llega en el claim `roles` del token simulado; la migración real está en [MIGRACION-ENTRA-ID.md](MIGRACION-ENTRA-ID.md) |
| 12 a 14 | **Base de datos** | Table Editor de Supabase: `postulaciones`, `archivos_cv` (el PDF guardado), `solicitudes`, `integracion_tareas` con estado `enviado`. O `npm run db:ver` | Qué guarda cada tabla y cómo se relacionan. Contraseñas con bcrypt |
| 14 a 16 | **Swagger** | `/api/docs`: `GET /auth/perfil` sin sesión → 401; login → 200; `POST /ofertas` inválido → 400; `POST /usuarios` con correo repetido → 409 | Documentación de todos los endpoints con ejemplos y errores |
| 16 a 18 | **Tests** | Terminal: `npm test` (frontend y backend) y la tabla de cobertura de [PRUEBAS.md](PRUEBAS.md) | Pruebas unitarias, de API con Supertest y de navegador con Playwright. Cobertura sobre 95% |
| 18 a 20 | **JWT y backend** + preguntas | `server/middleware/auth.js` y la cookie `aquachile_sesion` en las herramientas del navegador (HttpOnly) | Login → hash bcrypt → sesión en la tabla `sesiones` → JWT HS256 de 8 horas en cookie HttpOnly → cada ruta verifica firma, sesión y rol. Logout borra la sesión |

## Reparto sugerido

Tres integrantes, siguiendo el orden de la tabla:

1. Contexto + flujo del postulante (minutos 0 a 6).
2. Flujo del analista (IA, correos, Calendar, Drive) + flujo del evaluador (minutos 6 a 12).
3. Base de datos + Swagger + tests + JWT y backend (minutos 12 a 20).

Cada integrante explica una decisión de implementación de su bloque y puede mostrar sus aportes en el historial de GitHub.

## Si algo falla en vivo

- **No llega un correo:** Postulaciones muestra el estado del aviso. Explicar la cola con reintentos y seguir; se envía al terminar la siguiente petición.
- **Sin internet o Vercel caído:** plan B en el PC con `npm run build` y `npm run start:demo` (mismos casos de ejemplo, cuentas `@demo.cl` con `Aqua2026`; los correos quedan en cola).
- **La IA da un porcentaje bajo:** se usó otro CV u otra oferta. Con `CV-Armando-Lacas.pdf` y "Supervisor de producción" la coincidencia es alta y aparece la brecha de la licencia de conducir.
