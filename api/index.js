// Punto de entrada de Vercel: la misma API Express como función serverless.
// React compilado (dist/) lo sirve Vercel como sitio estático (ver vercel.json).
import app from '../server/app.js';
import { validarConfiguracionSesion } from '../server/middleware/auth.js';
import { crearServiciosExternos } from '../server/services/comunicaciones.js';
import { manejadoresDeIntegraciones } from '../server/services/integraciones.js';
import { procesarIntegraciones } from '../server/services/outbox.js';

// Detrás del proxy HTTPS de Vercel: req.protocol debe ser https para validar el origen.
app.set('trust proxy', true);

export function errorConfiguracion(env = process.env) {
  if (!env.DATABASE_URL) return 'Falta DATABASE_URL: configura la conexión a Supabase en Vercel.';
  try {
    validarConfiguracionSesion();
  } catch (error) {
    return error.message;
  }
  return '';
}

// En Vercel no hay un proceso permanente que revise la cola de correos, Calendar y Drive.
// Las tareas pendientes se procesan al terminar cada petición a la API (waitUntil mantiene viva
// la función hasta terminar) y una vez al día con Vercel Cron como respaldo.
let manejadores;
let enCurso = null;
export function procesarPendientes(limite = 5) {
  manejadores ??= manejadoresDeIntegraciones(crearServiciosExternos());
  enCurso ??= procesarIntegraciones(manejadores, limite)
    .catch(() => { console.error('No se pudieron procesar las integraciones.'); return 0; })
    .finally(() => { enCurso = null; });
  return enCurso;
}

function responder(res, estado, datos) {
  res.statusCode = estado;
  res.setHeader('Content-Type', 'application/json; charset=utf-8');
  res.setHeader('Cache-Control', 'no-store');
  res.end(JSON.stringify(datos));
}

function mantenerViva(promesa) {
  globalThis[Symbol.for('@vercel/request-context')]?.get?.()?.waitUntil?.(promesa);
}

export default async function handler(req, res) {
  const error = errorConfiguracion();
  if (error) {
    console.error('Configuración incompleta:', error);
    return responder(res, 500, { error: 'El servidor no está configurado. Revisa las variables de entorno en Vercel.' });
  }

  if (req.url.split('?')[0] === '/api/integraciones/procesar') {
    if (!process.env.CRON_SECRET || req.headers.authorization !== `Bearer ${process.env.CRON_SECRET}`) {
      return responder(res, 401, { error: 'No autorizado.' });
    }
    return responder(res, 200, { procesadas: await procesarPendientes(50) });
  }

  res.on('finish', () => mantenerViva(procesarPendientes()));
  return app(req, res);
}
