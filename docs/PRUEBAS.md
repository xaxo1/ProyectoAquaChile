# Informe de pruebas · Evaluación parcial 3

Se ejecutó con Node.js 24 y Vitest 4. La evidencia de cobertura mide por separado las líneas ejecutables del frontend y del backend. Cada configuración hace fallar la ejecución si su cobertura es inferior al 85%.

| Capa | Pruebas aprobadas | Líneas cubiertas | Cobertura |
|---|---:|---:|---:|
| Frontend | 77 | 878 de 899 | 97,66% |
| Backend | 11 | 691 de 723 | 95,57% |

## Reproducción

```bash
npm ci
npm run coverage:frontend
npm run coverage:backend
npm run build
npm run test:e2e
```

Los reportes HTML y JSON se generan en `coverage/frontend/` y `coverage/backend/`. Las pruebas usan datos sintéticos. Frontend incluye las páginas, componentes, contextos, servicios y utilidades de `src/`, fuera del arranque React y el propio montaje de pruebas. Backend incluye los módulos productivos de `server/`, fuera de los comandos de arranque e inicialización de CLI y las constantes de datos de muestra.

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
| Swagger UI y layout móvil | Playwright |

Testing Library emula las respuestas de la API en un navegador simulado. Supertest ejecuta el servidor Express real con PostgreSQL en memoria para aislar los escenarios. Playwright usa un servidor real, la compilación de React y una base en disco independiente que se elimina al completar la prueba. Para volver a generar las capturas, define `AQUACHILE_CAPTURAS=docs/capturas` para ese comando.

Las pruebas de integraciones verifican Resend y Google con respuestas simuladas, incluidas la repetición segura de correos, la carpeta con el CV y un documento adicional, y la reprogramación y cancelación de eventos. La configuración de Vitest aísla los proveedores reales y Supabase aunque estén configurados en la aplicación local. En una prueba aparte, Google Calendar respondió correctamente a una consulta de lectura.

## Evidencia reproducida

- [Salida de cobertura Frontend](evidencias/cobertura-frontend.txt)
- [Salida de cobertura Backend](evidencias/cobertura-backend.txt)
- [Salida de prueba de navegador](evidencias/demo-e2e.txt)

La demo verificada usa el [portal local](http://127.0.0.1:3001/oportunidades) y [Swagger UI](http://127.0.0.1:3001/api/docs/) después de iniciar el servidor. Credenciales ficticias en el [README](../README.md).
