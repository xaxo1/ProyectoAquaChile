import { randomUUID } from 'node:crypto';
import { REGEX_EMAIL } from '../../src/utils/validaciones.js';
import { encolar } from './outbox.js';

async function encolarAviso(ejecutar, clave, destinatario, asunto, texto) {
  if (!REGEX_EMAIL.test(destinatario ?? '')) return;
  await encolar(ejecutar, 'correo', clave, clave, { destinatario, asunto, texto, idempotencia: randomUUID() });
}

export function avisarRecepcion(ejecutar, { id, email, nombre, cargo }) {
  return encolarAviso(ejecutar, 'correo:postulacion:' + id, email, 'Recibimos tu postulación y tu CV | AquaChile',
    `Hola, ${nombre}.\n\nRegistramos tu postulación al cargo de ${cargo} con folio ${id}. Tu CV en PDF fue recibido y quedó adjunto a la postulación.\n\nEquipo de Reclutamiento y Selección\nAquaChile`);
}

export function avisarCvConsiderado(ejecutar, { id, email, nombre, cargo }) {
  return encolarAviso(ejecutar, 'correo:cv-considerado:' + id, email, 'Tu CV fue considerado | AquaChile',
    `Hola, ${nombre}.\n\nEl equipo de reclutamiento consideró tu CV para el cargo de ${cargo} (folio ${id}). Te contactaremos para conversar sobre los próximos pasos del proceso de selección.\n\nEquipo de Reclutamiento y Selección\nAquaChile`);
}

export async function avisarEvaluacionFinalizada(ejecutar, solicitud) {
  const { rows: [analista] } = await ejecutar(
    `SELECT email FROM usuarios WHERE rol = 'analista' AND nombre = $1 ORDER BY id LIMIT 1`, [solicitud.analista]);
  return encolarAviso(ejecutar, 'correo:evaluacion:' + solicitud.id, analista?.email,
    'Evaluación finalizada | AquaChile',
    `La solicitud de evaluación ${solicitud.id} para el cargo de ${solicitud.cargo} quedó finalizada. Puedes consultar el seguimiento en el panel interno de AquaChile.`);
}

// Aviso interno: llega al correo del equipo (el mismo donde se agendan las entrevistas).
// No adjunta el CV; el equipo lo revisa en el panel privado.
export function avisarNuevoPostulanteEquipo(ejecutar, { id, nombre, email, telefono, cargo }, env = process.env) {
  const destino = env.CORREO_EQUIPO || env.GMAIL_REMITENTE;
  const origen = env.APP_ORIGIN || (env.VERCEL_PROJECT_PRODUCTION_URL && 'https://' + env.VERCEL_PROJECT_PRODUCTION_URL)
    || 'http://127.0.0.1:' + (env.PORT || 3001);
  const panel = origen + '/postulaciones';
  return encolarAviso(ejecutar, 'correo:equipo:postulacion:' + id, destino,
    `Nuevo postulante: ${nombre} · ${cargo} | AquaChile`,
    `Se recibió una nueva postulación en el portal de AquaChile.\n\nFolio: ${id}\nPostulante: ${nombre}\n` +
    `Correo: ${email}\nTeléfono: ${telefono}\nOferta: ${cargo}\n\nEl CV quedó guardado en su carpeta privada. ` +
    `Revísalo en el panel interno: ${panel}\n\nAviso automático del sistema de Reclutamiento y Selección.`);
}
