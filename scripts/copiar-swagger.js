// Copia los recursos de Swagger UI dentro de dist/ para que Vercel los sirva como archivos
// estáticos en /api/docs/assets/. En el servidor local, Express los entrega en la misma ruta.
import { copyFileSync, mkdirSync } from 'node:fs';
import path from 'node:path';
import swaggerUiDist from 'swagger-ui-dist';

const destino = path.join('dist', 'api', 'docs', 'assets');
mkdirSync(destino, { recursive: true });
for (const archivo of ['swagger-ui.css', 'swagger-ui-bundle.js']) {
  copyFileSync(path.join(swaggerUiDist.absolutePath(), archivo), path.join(destino, archivo));
}
console.log('Swagger UI copiado en ' + destino);
