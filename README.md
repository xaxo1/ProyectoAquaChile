# AquaChile · Reclutamiento y Selección

Sistema de reclutamiento y selección de AquaChile: portal público de empleo, administración de ofertas y postulaciones, evaluaciones psicolaborales, avisos por correo, agenda de entrevistas en Google Calendar, expedientes en Google Drive y preguntas de entrevista sugeridas a partir del CV. El portal, el panel interno y la API Express comparten una base PostgreSQL. Desarrollado para la evaluación parcial 3 de DSY1104, Desarrollo Full Stack II, Duoc UC.

## Producción

| Vista | Dirección |
|---|---|
| Portal público de empleo | [proyecto-aqua-chile-two.vercel.app/oportunidades](https://proyecto-aqua-chile-two.vercel.app/oportunidades) |
| Panel interno | [proyecto-aqua-chile-two.vercel.app/login](https://proyecto-aqua-chile-two.vercel.app/login) |
| Swagger UI | [proyecto-aqua-chile-two.vercel.app/api/docs](https://proyecto-aqua-chile-two.vercel.app/api/docs) |

El sistema se despliega en **Vercel** con la base en **Supabase**. Sigue [DESPLIEGUE-VERCEL.md](docs/DESPLIEGUE-VERCEL.md): preparar Supabase y la cuenta de Paula desde un PC, importar el repositorio en Vercel y cargar las variables de entorno. Para la presentación, `npm run datos:presentacion` deja el panel con casos de ejemplo ([guion de 20 minutos](docs/DEMOSTRACION.md)).

## Instalación en un PC

Requiere Node.js 20.19+ en la rama 20, o Node.js 22.12 o posterior. En la carpeta que contiene `package.json`:

```bash
npm ci
npm run configurar      # crea .env y genera una clave JWT_SECRET propia
npm run build
npm run usuario:crear   # primera cuenta: analista de reclutamiento
npm start
```

| Vista | Dirección |
|---|---|
| Portal público de empleo | [http://127.0.0.1:3001/oportunidades](http://127.0.0.1:3001/oportunidades) |
| Panel interno | [http://127.0.0.1:3001/login](http://127.0.0.1:3001/login) |
| Swagger UI | [http://127.0.0.1:3001/api/docs](http://127.0.0.1:3001/api/docs) |

La base de datos se guarda en `.data/postgresql` (PostgreSQL embebido) y se conserva al reiniciar. Para usar PostgreSQL en Supabase u otro servidor, configura `DATABASE_URL` en `.env` antes de `npm run usuario:crear`.

### Puesta en marcha

1. Inicia sesión con la cuenta de analista y abre **Equipo** para crear las cuentas de los demás analistas y profesionales evaluadores. Cada persona cambia su contraseña inicial en **Mi cuenta** (clic en su nombre).
2. En **Ofertas**, crea y publica los cargos. Aparecen en el portal público.
3. Conecta Gmail, Google Calendar y Drive con la cuenta del equipo siguiendo [INTEGRACIONES.md](docs/INTEGRACIONES.md). Así salen los correos a postulantes, el aviso de cada nuevo postulante y las invitaciones de entrevista.

Si alguien olvida su contraseña: detén el servidor y ejecuta `npm run usuario:restablecer -- --email correo@empresa.cl`.

Si antes probaste el sistema con `npm run start:demo` en esta misma carpeta, la base contiene las cuentas ficticias: detén el servidor y borra la carpeta `.data` antes de `npm run usuario:crear` para empezar con una base limpia.

### Datos de prueba (opcional)

Para probar sin datos reales hay una base con cuentas y casos ficticios: `npm run start:demo` (cuentas `paula.herrera@demo.cl`, `camila.rojas@demo.cl` y otras con la contraseña `Aqua2026`). Úsala en una carpeta o base separada (`DB_LOCAL_DIR`), nunca en la base real: solo carga datos si la base no tiene cuentas, y sus contraseñas son públicas. En este modo los correos, Calendar y Drive quedan en cola sin enviarse. Los CV ficticios están en [docs/demo](docs/demo).

## Desarrollo y pruebas

| Comando | Uso |
|---|---|
| `npm run dev` | React/Vite en el puerto 5173 y Express en el 3001 |
| `npm run build` | Compila React y sus recursos en `dist/` |
| `npm run configurar` | Crea `.env` y genera `JWT_SECRET` sin borrar valores existentes |
| `npm start` | Inicia Express con la configuración del entorno |
| `npm run db:init` | Crea o actualiza el esquema y conserva los datos |
| `npm run db:demo` | Prepara una base dedicada y agrega datos ficticios si no tiene usuarios |
| `npm run datos:presentacion` | Agrega a la base configurada (local o Supabase) las cuentas del equipo, 12 casos en todas las etapas, evaluaciones y ofertas para la presentación. No borra ni duplica |
| `npm run db:ver` | Muestra las tablas, columnas y últimos registros (con el servidor detenido). Ej: `npm run db:ver -- ofertas` |
| `npm run usuario:crear` | Crea una cuenta interna (pide la contraseña sin mostrarla) |
| `npm run usuario:restablecer -- --email <correo>` | Cambia la contraseña de una cuenta y cierra sus sesiones |
| `npm run google:autorizar` | Autoriza Gmail, Calendar y Drive con la cuenta del equipo |
| `npm test` | Ejecuta las suites frontend y backend |
| `npm run coverage` | Ejecuta ambas suites, cada una con su umbral del 85% de líneas |
| `npm run test:e2e` | Prueba la versión compilada en Chromium con una base temporal |

Para ejecutar Playwright, instala Chromium con `npx playwright install chromium` o usa Edge instalado en Windows. Consulta el [informe de pruebas](docs/PRUEBAS.md) para reproducir las evidencias.

## Documentación

- [Despliegue en Vercel con Supabase](docs/DESPLIEGUE-VERCEL.md)
- [Documento técnico de integración](docs/INTEGRACION.md)
- [Activación de Gmail, Google Calendar y Drive con las cuentas del equipo](docs/INTEGRACIONES.md)
- [Informe de pruebas y evidencias](docs/PRUEBAS.md)
- [Guion de presentación de 20 minutos](docs/DEMOSTRACION.md)
- [Guía para la presentación: flujo, base de datos, Swagger, tests, JWT y backend](docs/GUIA-PRESENTACION.md)
- [Manual de usuario de la EA2](docs/MANUAL-USUARIO.pdf), histórico: no incluye Equipo, Mi cuenta ni las preguntas según el CV

El [repositorio GitHub del equipo](https://github.com/xaxo1/ProyectoAquaChile) es la referencia para el historial de aportes. Producción: Vercel + Supabase ([guía](docs/DESPLIEGUE-VERCEL.md)).

`src/` contiene React, Bootstrap y las validaciones compartidas. `server/` contiene Express, las rutas HTTP, la sesión JWT, el acceso a PostgreSQL y el modelo de soporte. El monolito entrega la API y React compilado bajo el mismo origen.
