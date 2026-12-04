import { randomUUID } from 'node:crypto';
import { Router } from 'express';
import multer from 'multer';
import { query, transaccion } from '../db.js';
import { ErrorHttp } from '../http.js';
import { soloRol } from '../middleware/auth.js';
import { insertarCandidato } from './candidatos.js';
import { SELECT_OFERTA } from './ofertas.js';
import { insertarSolicitud } from './solicitudes.js';
import { avisarCvConsiderado, avisarNuevoPostulanteEquipo, avisarRecepcion } from '../services/avisos.js';
import { registrarCv } from '../services/documentos.js';
import { configuracionIntegraciones } from '../services/comunicaciones.js';
import { reintentarFallidos } from '../services/outbox.js';
import { extraerTextoPdf } from '../services/textoPdf.js';
import { sugerirPreguntasConCv } from '../modeloEntrevista.js';
import { MAX_CV_BYTES, validarCv, validarPostulante } from '../../src/utils/reclutamiento.js';
import { idValido, tieneErrores } from '../../src/utils/validaciones.js';

const router = Router();
const adjuntar = multer({
  limits: { fileSize: MAX_CV_BYTES + 1, files: 1, fields: 4, fieldSize: 512, parts: 6 },
}).single('cv');

const SELECT_POSTULACION = `SELECT p.id, p.oferta_id AS "ofertaId", p.candidato_id AS "candidatoId",
  s.id AS "solicitudId", p.fecha, c.nombre, p.email, c.telefono, o.cargo,
  cv.carpeta, a.nombre AS "nombreCv", seguimiento.considerado_en AS "cvConsideradoEn",
  recepcion.estado AS "correoRecepcion", aviso.estado AS "correoCvConsiderado"
  FROM postulaciones p JOIN candidatos c ON c.id = p.candidato_id
  JOIN ofertas o ON o.id = p.oferta_id JOIN contenedores_cv cv ON cv.postulacion_id = p.id
  JOIN archivos_cv a ON a.contenedor_id = cv.id
  LEFT JOIN solicitudes s ON s.id = p.solicitud_id
  LEFT JOIN postulacion_seguimiento seguimiento ON seguimiento.postulacion_id = p.id
  LEFT JOIN integracion_tareas recepcion ON recepcion.clave = 'correo:postulacion:' || p.id
  LEFT JOIN integracion_tareas aviso ON aviso.clave = 'correo:cv-considerado:' || p.id`;

router.post('/', adjuntar, async (req, res) => {
  const datos = req.body ?? {};
  const errores = validarPostulante(datos);
  if (!idValido(datos.ofertaId)) errores.ofertaId = 'Selecciona una oferta válida.';
  const firma = req.file?.buffer.subarray(0, 8).toString('ascii');
  const errorCv = validarCv(req.file);
  if (errorCv) errores.cv = errorCv;
  else if (!/^%PDF-\d\.\d/.test(firma)) errores.cv = 'El contenido del archivo no corresponde a un PDF.';
  if (tieneErrores(errores)) {
    return res.status(400).json({ error: 'Revisa los datos de la postulación.', errores });
  }

  const nombre = datos.nombre.trim();
  const email = datos.email.trim().toLowerCase();
  const idCv = randomUUID();
  const slug = nombre.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase().replace(/[^a-z]+/g, '-').replace(/^-|-$/g, '');
  const carpeta = `${slug}-${idCv}`;
  const archivo = req.file.originalname.replace(/[\p{C}]/gu, '').slice(0, 176).replace(/\.pdf$/i, '') + '.pdf';
  try {
    const id = await transaccion(async (query) => {
      const { rows: [oferta] } = await query(`${SELECT_OFERTA} WHERE id = $1 AND publicada FOR SHARE`, [datos.ofertaId]);
      if (!oferta) throw new ErrorHttp(404, 'La oferta ya no está disponible.');
      const candidato = await insertarCandidato({
        nombre, email, telefono: datos.telefono, cargo: oferta.cargo,
        familiaCargo: oferta.familiaCargo, ubicacion: oferta.ubicacion, origen: 'Externo',
      }, query);
      const { rows: [postulacion] } = await query(
        'INSERT INTO postulaciones (oferta_id, candidato_id, email) VALUES ($1, $2, $3) RETURNING id',
        [oferta.id, candidato.id, email]
      );
      await query('INSERT INTO contenedores_cv (id, postulacion_id, carpeta) VALUES ($1, $2, $3)',
        [idCv, postulacion.id, carpeta]);
      await query('INSERT INTO archivos_cv (contenedor_id, nombre, contenido) VALUES ($1, $2, $3)',
        [idCv, archivo, new Uint8Array(req.file.buffer)]);
      await avisarRecepcion(query, { id: postulacion.id, email, nombre, cargo: oferta.cargo });
      await avisarNuevoPostulanteEquipo(query, { id: postulacion.id, email, nombre, telefono: candidato.telefono, cargo: oferta.cargo });
      await registrarCv(query, candidato.id, postulacion.id, archivo);
      return postulacion.id;
    });
    res.status(201).json({ id });
  } catch (error) {
    if (error.code === '23505' && error.constraint === 'postulaciones_oferta_id_email_key') {
      return res.status(409).json({ error: 'Ya existe una postulación para esta oferta con ese correo.' });
    }
    throw error;
  }
});

export const postulacionesInternas = Router();
postulacionesInternas.use(soloRol('analista'));
postulacionesInternas.param('id', (req, res, next, id) => {
  if (!idValido(id)) return res.status(404).json({ error: 'Postulación no encontrada.' });
  next();
});

postulacionesInternas.get('/', async (req, res) => {
  const { rows } = await query(`${SELECT_POSTULACION} ORDER BY p.fecha DESC, p.id DESC`);
  const { correo, proveedorCorreo } = configuracionIntegraciones();
  res.json(rows.map((postulacion) => ({ ...postulacion, correoDisponible: correo, proveedorCorreo })));
});

postulacionesInternas.post('/:id/considerar-cv', async (req, res) => {
  await transaccion(async (ejecutar) => {
    const { rows: [postulacion] } = await ejecutar(`${SELECT_POSTULACION} WHERE p.id = $1 FOR UPDATE OF p`,
      [req.params.id]);
    if (!postulacion) throw new ErrorHttp(404, 'Postulación no encontrada.');
    if (!postulacion.cvConsideradoEn) {
      await ejecutar(`INSERT INTO postulacion_seguimiento (postulacion_id, analista_id)
        VALUES ($1, $2) ON CONFLICT DO NOTHING`, [postulacion.id, req.usuario.id]);
      await avisarCvConsiderado(ejecutar, postulacion);
    } else {
      await reintentarFallidos(ejecutar, 'correo:cv-considerado:' + postulacion.id);
    }
  });
  res.status(204).end();
});

postulacionesInternas.post('/:id/reintentar-recepcion', async (req, res) => {
  const { rowCount } = await query('SELECT 1 FROM postulaciones WHERE id = $1', [req.params.id]);
  if (!rowCount) throw new ErrorHttp(404, 'Postulación no encontrada.');
  await reintentarFallidos(query, 'correo:postulacion:' + req.params.id);
  res.status(204).end();
});

postulacionesInternas.get('/:id/cv', async (req, res) => {
  const { rows: [cv] } = await query(
    `SELECT a.nombre, a.contenido FROM archivos_cv a
       JOIN contenedores_cv cv ON cv.id = a.contenedor_id
       JOIN postulaciones p ON p.id = cv.postulacion_id
       JOIN candidatos c ON c.id = p.candidato_id
       WHERE p.id = $1`,
    [req.params.id]
  );
  if (!cv) return res.status(404).json({ error: 'CV no encontrado.' });
  res.attachment(cv.nombre).type('application/pdf').send(Buffer.from(cv.contenido));
});

// IA: preguntas de entrevista a partir del CV del postulante y la oferta a la que postula.
// El texto del CV se extrae y analiza en el servidor; no se envía a servicios externos.
postulacionesInternas.get('/:id/preguntas', async (req, res) => {
  const { rows: [fila] } = await query(
    `SELECT o.cargo, o.descripcion, o.funciones, o.requisitos, a.contenido
       FROM postulaciones p JOIN ofertas o ON o.id = p.oferta_id
       JOIN contenedores_cv cv ON cv.postulacion_id = p.id
       JOIN archivos_cv a ON a.contenedor_id = cv.id WHERE p.id = $1`, [req.params.id]);
  if (!fila) return res.status(404).json({ error: 'Postulación no encontrada.' });
  const { contenido, ...oferta } = fila;
  res.json(sugerirPreguntasConCv(oferta, extraerTextoPdf(contenido)));
});

postulacionesInternas.post('/:id/solicitud', async (req, res) => {
  const resultado = await transaccion(async (query) => {
    const { rows: [p] } = await query(
      `SELECT p.id, p.candidato_id, s.id AS solicitud_id, o.cargo, o.familia_cargo, o.ubicacion
       FROM postulaciones p JOIN ofertas o ON o.id = p.oferta_id
       JOIN candidatos c ON c.id = p.candidato_id
       LEFT JOIN solicitudes s ON s.id = p.solicitud_id
       WHERE p.id = $1 FOR UPDATE OF p`,
      [req.params.id]
    );
    if (!p) throw new ErrorHttp(404, 'Postulación no encontrada.');
    if (p.solicitud_id) return { id: p.solicitud_id, nueva: false };

    const solicitud = await insertarSolicitud({
      candidatoId: p.candidato_id, cargo: p.cargo, familiaCargo: p.familia_cargo,
      ubicacion: p.ubicacion, analista: req.usuario.nombre,
    }, req.usuario.nombre, query);
    await query('UPDATE postulaciones SET solicitud_id = $1 WHERE id = $2', [solicitud.id, p.id]);
    return { id: solicitud.id, nueva: true };
  });
  res.status(resultado.nueva ? 201 : 200).json({ id: resultado.id });
});

export default router;
