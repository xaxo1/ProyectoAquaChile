# Informe de pruebas · Evaluación parcial 3

Se ejecutó con Vitest 4 en Windows con Node.js 24 y se volvió a reproducir en Linux con Node.js 22. La evidencia de cobertura mide por separado las líneas ejecutables del frontend y del backend. Cada configuración hace fallar la ejecución si su cobertura es inferior al 85%.

| Capa | Pruebas aprobadas | Líneas cubiertas | Cobertura |
|---|---:|---:|---:|
| Frontend | 82 | 988 de 1009 | 97,91% |
| Backend | 79 | 1006 de 1047 | 96,08% |

## Reproducción

```bash
npm ci
npm run coverage:frontend
npm run coverage:backend
npm run build
npm run test:e2e
```

Los reportes HTML y JSON se generan en `coverage/frontend/` y `coverage/backend/`. Las pruebas usan datos sintéticos. Frontend incluye las páginas, componentes, contextos, servicios y utilidades de `src/`, fuera del arranque React y el propio montaje de pruebas. Backend incluye los módulos productivos de `server/`, fuera de los comandos de arranque e inicialización de CLI y las constantes de datos de muestra.

## Organización de las pruebas del backend

| Archivo | Tipo | Pruebas | Qué cubre |
|---|---|---:|---|
| `server/unitarias.test.js` | Unitarias y de endpoint | 35 | Una regla por prueba: roles (`soloRol`), lectura del JWT, protección de origen, validación de ofertas, postulante y CV (tipo, extensión y tamaño), reglas de cambio de etapa, modelo de IA, rutas protegidas (401) y rechazos de la postulación (400) |
| `server/api.test.js` | Integración con Supertest | 6 | Recorridos completos: sesión, Swagger, ofertas, postulación con CV, solicitud y evaluación |
| `server/integraciones.test.js` | Integración con proveedores simulados | 5 | Correo, Drive, Calendar y conexión TLS a Supabase |
| `server/mejoras.test.js` | Unitarias e integración | 18 | Lectura de texto de PDF, preguntas según CV, mensaje y envío por Gmail API, aviso de nuevo postulante al equipo, endpoint de preguntas (401, 403, 404 y 200) e invitados de Calendar con `CORREO_EQUIPO` |
| `server/cuentas.test.js` | Unitarias y de endpoint | 7 | Reglas de contraseña y cuenta, creación de cuentas por el analista (401, 403, 400, 409 y 201) y cambio de contraseña con cierre de las otras sesiones |
| `server/vercel.test.js` | Integración del punto de entrada de Vercel | 6 | Variables obligatorias, respuesta sin detalles internos, origen detrás del proxy HTTPS, procesamiento de la cola con `waitUntil`, ruta del Cron protegida y enlace con el dominio de producción |
| `server/presentacion.test.js` | Base de datos | 1 | Datos de presentación sobre una base con la cuenta real de Paula: no cambia su contraseña, carga todas las etapas, correos `@example.com` y no duplica al repetirse |
| `server/db/preparar.test.js` | Base de datos | 1 | Actualización de una base existente sin perder datos |

| Escenario | Evidencia |
|---|---|
| Login, restauración de sesión y logout | Testing Library + user-event, Supertest y Playwright |
| Permisos por rol y origen | Testing Library + user-event, Supertest y Playwright |
| Alta, edición, publicación, despublicación y filtrado de ofertas | Testing Library + user-event y Supertest. Publicación y filtrado también en Playwright |
| Validación de la postulación y adjunto privado | Testing Library + user-event, Supertest y Playwright |
| Descarga y comparación del contenido del CV | Supertest y Playwright |
| Asignación, transiciones y evaluación finalizada | Testing Library + user-event, Supertest y Playwright |
| Repetición concurrente de la creación de solicitud | Supertest sobre PostgreSQL embebido |
| Persistencia del adjunto y la evaluación después de reiniciar | Playwright contra el servidor compilado y PostgreSQL embebido en disco |
| Modelo y explicación de las sugerencias | Prueba de funciones, Supertest y Playwright |
| Preguntas de IA basadas en el CV del postulante | Prueba de funciones, Supertest, Testing Library y Playwright |
| Aviso de nuevo postulante y envío por Gmail | Supertest con proveedor simulado |
| Cuentas del equipo y cambio de contraseña | Prueba de funciones, Supertest y Testing Library |
| Swagger UI y layout móvil | Playwright |

Testing Library emula las respuestas de la API en un navegador simulado. Supertest ejecuta el servidor Express real con PostgreSQL en memoria para aislar los escenarios. Playwright usa un servidor real, la compilación de React y una base en disco independiente que se elimina al completar la prueba. Para volver a generar las capturas, define `AQUACHILE_CAPTURAS=docs/capturas` para ese comando.

Las pruebas de integraciones verifican Resend y Google con respuestas simuladas, incluidas la repetición segura de correos, la carpeta con el CV y un documento adicional, y la reprogramación y cancelación de eventos. La configuración de Vitest aísla los proveedores reales y Supabase aunque estén configurados en la aplicación local. En una prueba aparte, Google Calendar respondió correctamente a una consulta de lectura.

## Evidencia reproducida

- [Salida de cobertura Frontend](evidencias/cobertura-frontend.txt)
- [Salida de cobertura Backend](evidencias/cobertura-backend.txt)
- [Salida de prueba de navegador](evidencias/demo-e2e.txt)

La demo verificada usa el [portal local](http://127.0.0.1:3001/oportunidades) y [Swagger UI](http://127.0.0.1:3001/api/docs/) después de iniciar el servidor. Credenciales ficticias en el [README](../README.md).
