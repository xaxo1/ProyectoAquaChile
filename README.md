# AquaChile · Reclutamiento y Selección

MVP académico de la evaluación parcial 3 de DSY1104, Desarrollo Full Stack II, Duoc UC. El portal público, la administración de ofertas y las evaluaciones psicolaborales comparten una API Express y una base PostgreSQL. La demo usa nombres, cuentas y CV ficticios.

## Demo local

Requiere Node.js 20.19+ en la rama 20, o Node.js 22.12 o posterior. Descomprime el ZIP, abre una terminal en la carpeta que contiene `package.json` y ejecuta:

```bash
npm ci
npm run build
npm run start:demo
```

| Vista | Dirección |
|---|---|
| Portal público | [http://127.0.0.1:3001/oportunidades](http://127.0.0.1:3001/oportunidades) |
| Acceso interno | [http://127.0.0.1:3001/login](http://127.0.0.1:3001/login) |
| Swagger UI | [http://127.0.0.1:3001/api/docs/](http://127.0.0.1:3001/api/docs/) |

La demo crea PostgreSQL embebido en `.data/postgresql` al arrancar por primera vez. El servidor conserva las ofertas, las postulaciones, los CV y las evaluaciones al reiniciar. Las siguientes cuentas ficticias usan la contraseña `Aqua2026`.

| Cuenta | Rol |
|---|---|
| `paula.herrera@demo.cl` | Analista de reclutamiento |
| `rodrigo.lagos@demo.cl` | Analista de reclutamiento |
| `camila.rojas@demo.cl` | Profesional evaluador |
| `diego.munoz@demo.cl` | Profesional evaluador |
| `fernanda.soto@demo.cl` | Profesional evaluador |

Usa [CV-Isabel-Fuentes.pdf](docs/demo/CV-Isabel-Fuentes.pdf) para probar una postulación. El analista encuentra el archivo en **Postulaciones**, puede descargarlo y crear la solicitud vinculada. Para registrar una evaluación, inicia sesión con la cuenta del profesional asignado después de mover el caso a **Entrevista realizada**.

## Desarrollo y pruebas

| Comando | Uso |
|---|---|
| `npm run dev` | React/Vite en el puerto 5173 y Express en el 3001 |
| `npm run build` | Compila React y sus recursos en `dist/` |
| `npm start` | Inicia Express con la configuración del entorno |
| `npm run db:init` | Crea o actualiza el esquema y conserva los datos |
| `npm run db:demo` | Prepara una base dedicada y agrega datos ficticios si no tiene usuarios |
| `npm test` | Ejecuta las suites frontend y backend |
| `npm run coverage` | Ejecuta ambas suites, cada una con su umbral del 85% de líneas |
| `npm run test:e2e` | Prueba la versión compilada en Chromium con una base temporal |

Para ejecutar Playwright, instala Chromium con `npx playwright install chromium` o usa Edge instalado en Windows. Consulta el [informe de pruebas](docs/PRUEBAS.md) para reproducir las evidencias.

## Documentación

- [Manual de usuario con capturas](docs/MANUAL-USUARIO.pdf)
- [Documento técnico de integración](docs/INTEGRACION.md)
- [Activación y uso de Resend, Google Calendar y Drive](docs/INTEGRACIONES.md)
- [Informe de pruebas y evidencias](docs/PRUEBAS.md)
- [Guion para la demostración de 30 minutos](docs/DEMOSTRACION.md)

El [repositorio GitHub del equipo](https://github.com/xaxo1/ProyectoAquaChile) es la referencia para el historial de aportes. Esta versión se entrega en ZIP para revisión local. El despliegue verificado corresponde a la demo local.

`src/` contiene React, Bootstrap y las validaciones compartidas. `server/` contiene Express, las rutas HTTP, la sesión JWT, el acceso a PostgreSQL y el modelo de soporte. El monolito entrega la API y React compilado bajo el mismo origen.
