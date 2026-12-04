import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import express from 'express';
import { MulterError } from 'multer';
import swaggerUiDist from 'swagger-ui-dist';
import { ErrorHttp } from './http.js';
import { query } from './db.js';
import { verificarOrigen, verificarToken } from './middleware/auth.js';
import authRoutes from './routes/auth.js';
import candidatosRoutes from './routes/candidatos.js';
import solicitudesRoutes from './routes/solicitudes.js';
import usuariosRoutes from './routes/usuarios.js';
import ofertasRoutes, { ofertasPublicas } from './routes/ofertas.js';
import postulacionesRoutes, { postulacionesInternas } from './routes/postulaciones.js';
import openapi from './openapi.js';

const app = express();
app.disable('x-powered-by');
app.use('/api', (req, res, next) => {
  res.set({ 'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff' });
  next();
});
app.use('/api', verificarOrigen);
app.use(express.json({ limit: '96kb' }));

app.get('/api/salud', async (req, res) => {
  await query('SELECT 1');
  res.json({ ok: true });
});

app.get('/api/openapi.json', (req, res) => res.json(openapi));
// Responde con y sin "/" final: en Vercel la dirección terminada en "/" no llega a la API.
app.get('/api/docs', (req, res) => {
  res.type('html').send(`<!doctype html>
<html lang="es"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>API AquaChile | Swagger UI</title><link rel="stylesheet" href="/api/docs/assets/swagger-ui.css"></head>
<body><div id="swagger-ui"></div><script src="/api/docs/assets/swagger-ui-bundle.js"></script>
<script>SwaggerUIBundle({url:'/api/openapi.json',dom_id:'#swagger-ui',validatorUrl:null})</script></body></html>`);
});
for (const archivo of ['swagger-ui.css', 'swagger-ui-bundle.js']) {
  app.get('/api/docs/assets/' + archivo, (req, res) => res.sendFile(archivo, { root: swaggerUiDist.absolutePath() }));
}

app.use('/api/auth', authRoutes);
app.use('/api/publico/ofertas', ofertasPublicas);
app.use('/api/postulaciones', postulacionesRoutes);

app.use('/api/candidatos', verificarToken, candidatosRoutes);
app.use('/api/solicitudes', verificarToken, solicitudesRoutes);
app.use('/api/usuarios', verificarToken, usuariosRoutes);
app.use('/api/ofertas', verificarToken, ofertasRoutes);
app.use('/api/gestion/postulaciones', verificarToken, postulacionesInternas);

app.use('/api', (req, res) => res.status(404).json({ error: 'Ruta no encontrada.' }));

const dist = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'dist');
if (fs.existsSync(dist)) {
  app.use(express.static(dist));
  app.get('/{*ruta}', (req, res) => res.sendFile(path.join(dist, 'index.html')));
}

app.use((err, req, res, next) => {
  if (res.headersSent) return next(err);
  if (err instanceof ErrorHttp) return res.status(err.status).json({ error: err.message, errores: err.errores });
  if (err instanceof MulterError) {
    const tamano = err.code === 'LIMIT_FILE_SIZE';
    return res.status(tamano ? 413 : 400).json({
      error: tamano ? 'El archivo supera los 4 MB.' : 'Envía un solo archivo y completa los campos del formulario.',
    });
  }
  if (err.type === 'entity.too.large') return res.status(413).json({ error: 'El cuerpo de la petición supera el límite.' });
  if (err.type === 'entity.parse.failed' || /^(Multipart:|Unexpected end of form)/.test(err.message)) {
    return res.status(400).json({ error: 'El cuerpo de la petición no tiene un formato válido.' });
  }
  if (err.code === '23503') return res.status(409).json({ error: 'Existen registros relacionados con este elemento.' });
  console.error('Error en la API', req.method, err.code ?? err.name);
  res.status(500).json({ error: 'Ocurrió un error en el servidor. Intenta nuevamente.' });
});

export default app;
