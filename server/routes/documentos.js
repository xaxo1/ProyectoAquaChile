import { Router } from 'express';
import multer from 'multer';
import { query, transaccion } from '../db.js';
import { ErrorHttp } from '../http.js';
import { configuracionIntegraciones } from '../services/comunicaciones.js';
import { registrarDocumento, sincronizarCarpeta } from '../services/documentos.js';
import { idValido } from '../../src/utils/validaciones.js';
import { MAX_CV_BYTES } from '../../src/utils/reclutamiento.js';

const router = Router({ mergeParams: true });
const adjunto = multer({ limits: { fileSize: MAX_CV_BYTES + 1, files: 1, fields: 0 } }).single('documento');

router.use(async (req, res, next) => {
  const { rowCount } = await query('SELECT 1 FROM candidatos WHERE id = $1', [req.params.id]);
  if (!rowCount) throw new ErrorHttp(404, 'Candidato no encontrado.');
  next();
});

router.get('/', async (req, res) => {
  const [carpetas, archivos] = await Promise.all([
    query(`SELECT d.url, t.estado, t.ultimo_error AS "error"
      FROM drive_carpetas d LEFT JOIN integracion_tareas t ON t.clave = 'drive:candidato:' || d.candidato_id
      WHERE d.candidato_id = $1`, [req.params.id]),
    query(`SELECT d.id, d.nombre, d.url, d.postulacion_id AS "postulacionId", t.estado, t.ultimo_error AS "error"
      FROM drive_documentos d LEFT JOIN integracion_tareas t ON t.clave = 'drive:documento:' || d.id
      WHERE d.candidato_id = $1 ORDER BY d.id`, [req.params.id]),
  ]);
  res.json({ disponible: configuracionIntegraciones().drive, carpeta: carpetas.rows[0] ?? null, documentos: archivos.rows });
});

router.post('/sincronizar', async (req, res) => {
  await transaccion((ejecutar) => sincronizarCarpeta(ejecutar, Number(req.params.id)));
  res.status(204).end();
});

router.post('/', adjunto, async (req, res) => {
  const archivo = req.file;
  const firma = archivo?.buffer.subarray(0, 8).toString('ascii');
  if (!archivo || archivo.size > MAX_CV_BYTES || !/\.pdf$/i.test(archivo.originalname) || archivo.mimetype !== 'application/pdf' ||
      !/^%PDF-\d\.\d/.test(firma)) {
    throw new ErrorHttp(400, 'Adjunta un documento PDF válido de hasta 5 MB.');
  }
  const nombre = archivo.originalname.replace(/[\p{C}]/gu, '').slice(0, 176).replace(/\.pdf$/i, '') + '.pdf';
  const documento = await transaccion((ejecutar) => registrarDocumento(ejecutar, Number(req.params.id), nombre, archivo.buffer));
  res.status(201).json(documento);
});

router.get('/:documentoId/archivo', async (req, res) => {
  if (!idValido(req.params.documentoId)) throw new ErrorHttp(404, 'Documento no encontrado.');
  const { rows: [archivo] } = await query(`
    SELECT d.nombre, COALESCE(d.contenido, a.contenido) AS contenido FROM drive_documentos d
    LEFT JOIN contenedores_cv c ON c.postulacion_id = d.postulacion_id
    LEFT JOIN archivos_cv a ON a.contenedor_id = c.id
    WHERE d.candidato_id = $1 AND d.id = $2`, [req.params.id, req.params.documentoId]);
  if (!archivo?.contenido) throw new ErrorHttp(404, 'Documento no encontrado.');
  res.attachment(archivo.nombre).type('application/pdf').send(Buffer.from(archivo.contenido));
});

export default router;
