# Guion de demostración · 30 minutos

Antes de exponer, inicia la demo y abre el portal público, el login y Swagger. Prepara el CV ficticio en `docs/demo/CV-Isabel-Fuentes.pdf` y revisa el historial real del repositorio para que cada integrante pueda señalar sus aportes.

| Minutos | Demostración |
|---|---|
| 00 a 05 | Problema de reclutamiento, arquitectura monolítica, React, API y relaciones de la base |
| 05 a 10 | Login de analista, Swagger, consulta de perfil, creación y publicación de una oferta |
| 10 a 15 | Portal sin sesión, búsqueda, categoría, detalle, validación y envío de postulación con CV |
| 15 a 20 | Postulación interna, contenedor privado, descarga de CV, creación de solicitud y asignación |
| 20 a 25 | Login como evaluador responsable, entrevista realizada, evaluación, cierre, dashboard y sugerencias de IA |
| 25 a 30 | Resultados y comandos de cobertura, persistencia tras reinicio, manual, límites y preguntas |

El equipo distribuye los bloques de forma equilibrada. Cada integrante explica una decisión de implementación y muestra sus aportes comprobables en GitHub. Los ejemplos que se muestran en el flujo son ficticios.

## Comprobaciones durante la exposición

- Iniciar un navegador privado para buscar la oferta y comprobar que la descarga del CV exige sesión.
- Mostrar en Swagger un 400 de datos inválidos y un 401 sin sesión. En el rol evaluador, la descarga devuelve 403.
- Abrir la oferta administrada y pedir sugerencias. Explicar los términos del modelo y la revisión humana de las preguntas.
- Identificar en el dashboard los estados Pendiente, En proceso y Finalizada. Mostrar los porcentajes por capa en el informe de pruebas.
