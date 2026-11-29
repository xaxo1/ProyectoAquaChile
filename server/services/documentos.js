import { query } from '../db.js';
import { encolar, reintentarFallidos } from './outbox.js';
import { ErrorProveedor } from './comunicaciones.js';

const grupoDrive = (id) => 'drive:candidato:' + id;

export async function prepararCarpeta(ejecutar, candidatoId) {
  await ejecutar('INSERT INTO drive_carpetas (candidato_id) VALUES ($1) ON CONFLICT DO NOTHING', [candidatoId]);
  const grupo = grupoDrive(candidatoId);
  await encolar(ejecutar, 'drive', grupo, grupo, { candidatoId });
}

async function encolarDocumento(ejecutar, candidatoId, documentoId) {
  await encolar(ejecutar, 'drive', grupoDrive(candidatoId), 'drive:documento:' + documentoId, { candidatoId, documentoId });
}

export async function registrarCv(ejecutar, candidatoId, postulacionId, nombre) {
  await prepararCarpeta(ejecutar, candidatoId);
  const { rows: [documento] } = await ejecutar(
    `INSERT INTO drive_documentos (candidato_id, postulacion_id, nombre) VALUES ($1, $2, $3)
     ON CONFLICT (postulacion_id) DO NOTHING RETURNING id`, [candidatoId, postulacionId, nombre]
  );
  if (documento) await encolarDocumento(ejecutar, candidatoId, documento.id);
}

export async function registrarDocumento(ejecutar, candidatoId, nombre, contenido) {
  await prepararCarpeta(ejecutar, candidatoId);
  const { rows: [documento] } = await ejecutar(
    `INSERT INTO drive_documentos (candidato_id, nombre, contenido) VALUES ($1, $2, $3) RETURNING id`,
    [candidatoId, nombre, new Uint8Array(contenido)]
  );
  await encolarDocumento(ejecutar, candidatoId, documento.id);
  return documento;
}

export async function sincronizarCarpeta(ejecutar, candidatoId) {
  await prepararCarpeta(ejecutar, candidatoId);
  const { rows } = await ejecutar(
    `SELECT p.id, a.nombre FROM postulaciones p
     JOIN contenedores_cv c ON c.postulacion_id = p.id
     JOIN archivos_cv a ON a.contenedor_id = c.id WHERE p.candidato_id = $1`, [candidatoId]
  );
  for (const { id, nombre } of rows) await registrarCv(ejecutar, candidatoId, id, nombre);
  await reintentarFallidos(ejecutar, grupoDrive(candidatoId));
}

async function idDeGoogle(tabla, campo, id, actual, servicios) {
  if (actual) return actual;
  const nuevo = await servicios.reservarIdDrive();
  const { rows: [resultado] } = await query(
    `UPDATE ${tabla} SET google_id = COALESCE(google_id, $2) WHERE ${campo} = $1 RETURNING google_id`,
    [id, nuevo]
  );
  return resultado?.google_id;
}

export async function subirADrive({ candidatoId, documentoId }, servicios) {
  const { rows: [carpeta] } = await query(
    `SELECT d.google_id, d.url, c.nombre FROM drive_carpetas d
     JOIN candidatos c ON c.id = d.candidato_id WHERE d.candidato_id = $1`, [candidatoId]
  );
  if (!carpeta) return;
  const carpetaId = await idDeGoogle('drive_carpetas', 'candidato_id', candidatoId, carpeta.google_id, servicios);
  if (!carpeta.url) {
    const confirmada = await servicios.carpetaDrive(carpetaId, `${carpeta.nombre} (${candidatoId})`);
    if (!confirmada) throw new ErrorProveedor('Google Drive', 502);
    await query('UPDATE drive_carpetas SET url = $2 WHERE candidato_id = $1',
      [candidatoId, 'https://drive.google.com/drive/folders/' + encodeURIComponent(carpetaId)]);
  }
  if (!documentoId) return;
  const { rows: [documento] } = await query(
    `SELECT d.nombre, d.google_id, d.url, COALESCE(d.contenido, a.contenido) AS contenido
     FROM drive_documentos d LEFT JOIN contenedores_cv c ON c.postulacion_id = d.postulacion_id
     LEFT JOIN archivos_cv a ON a.contenedor_id = c.id WHERE d.id = $1 AND d.candidato_id = $2`,
    [documentoId, candidatoId]
  );
  if (!documento?.contenido || documento.url) return;
  const archivoId = await idDeGoogle('drive_documentos', 'id', documentoId, documento.google_id, servicios);
  const confirmado = await servicios.archivoDrive(archivoId, carpetaId, documento.nombre, documento.contenido);
  if (!confirmado) throw new ErrorProveedor('Google Drive', 502);
  await query('UPDATE drive_documentos SET url = $2 WHERE id = $1',
    [documentoId, 'https://drive.google.com/file/d/' + encodeURIComponent(archivoId) + '/view']);
}
