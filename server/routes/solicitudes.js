import { Router } from 'express';
import { query, transaccion } from '../db.js';
import { ErrorHttp } from '../http.js';
import { soloRol } from '../middleware/auth.js';
import { cancelarCalendario, confirmarCalendario, datosDeHorario, guardarHorario, zonaEntrevistas } from '../services/agenda.js';
import { avisarEvaluacionFinalizada } from '../services/avisos.js';
import { configuracionIntegraciones } from '../services/comunicaciones.js';
import { reintentarFallidos } from '../services/outbox.js';
import {
  idValido, tieneErrores, validarAsignacion, validarCambioEtapa, validarEvaluacion, validarSolicitud,
} from '../../src/utils/validaciones.js';

const router = Router();

const SELECT_SOLICITUD = `
  SELECT s.id, candidato_id AS "candidatoId", cargo, familia_cargo AS "familiaCargo", ubicacion,
         analista, responsable_id AS "responsableId", etapa, fecha_solicitud AS "fechaSolicitud",
         fecha_entrevista AS "fechaEntrevista", observaciones,
         a.hora AS "horaEntrevista", a.duracion AS "duracionMinutos", a.url AS "urlCalendario", a.url_meet AS "urlMeet",
         (SELECT estado FROM integracion_tareas t
          WHERE t.clave = 'calendario:' || s.id || ':' || a.revision::text) AS "estadoCalendario"
  FROM solicitudes s LEFT JOIN agenda_entrevistas a ON a.solicitud_id = s.id`;

const SELECT_EVALUACION = `
  SELECT id, solicitud_id AS "solicitudId", fecha_evaluacion AS "fechaEvaluacion",
         resultado, observaciones, estado
  FROM evaluaciones`;

async function conHistorial(solicitudes, ejecutar = query) {
  if (!solicitudes.length) return [];
  const { rows } = await ejecutar(
    `SELECT solicitud_id AS "solicitudId", etapa, fecha, comentario, usuario
     FROM historial_etapas WHERE solicitud_id = ANY($1::int[]) ORDER BY id`,
    [solicitudes.map((s) => s.id)]
  );
  const historiales = new Map();
  for (const { solicitudId, ...detalle } of rows) {
    if (!historiales.has(solicitudId)) historiales.set(solicitudId, []);
    historiales.get(solicitudId).push(detalle);
  }
  const calendarioDisponible = configuracionIntegraciones().calendario;
  return solicitudes.map((s) => ({ ...s, historial: historiales.get(s.id) ?? [],
    calendarioDisponible, zonaEntrevista: zonaEntrevistas() }));
}

async function buscarSolicitud(id, ejecutar = query, bloquear = false) {
  const { rows } = await ejecutar(`${SELECT_SOLICITUD} WHERE s.id = $1${bloquear ? ' FOR UPDATE OF s' : ''}`, [id]);
  if (!rows.length) throw new ErrorHttp(404, 'Solicitud no encontrada.');
  const [solicitud] = await conHistorial(rows, ejecutar);
  return solicitud;
}

async function buscarEvaluacion(solicitudId, ejecutar = query) {
  const { rows } = await ejecutar(`${SELECT_EVALUACION} WHERE solicitud_id = $1`, [solicitudId]);
  return rows[0] ?? null;
}

async function registrarEtapa(ejecutar, id, etapa, comentario, usuario) {
  await ejecutar('INSERT INTO historial_etapas (solicitud_id, etapa, comentario, usuario) VALUES ($1, $2, $3, $4)',
    [id, etapa, comentario, usuario]);
}

export async function insertarSolicitud(datos, usuario, ejecutar) {
  const { rows: [{ id }] } = await ejecutar(
    `INSERT INTO solicitudes (candidato_id, cargo, familia_cargo, ubicacion, analista, responsable_id, observaciones)
     VALUES ($1, $2, $3, $4, $5, $6, $7) RETURNING id`,
    [Number(datos.candidatoId), datos.cargo.trim(), datos.familiaCargo, datos.ubicacion ?? '',
      datos.analista.trim(), datos.responsableId || null, (datos.observaciones ?? '').trim()]
  );
  await registrarEtapa(ejecutar, id, 'recibida', 'Solicitud creada', usuario);
  return buscarSolicitud(id, ejecutar);
}

async function verificarEvaluador(id, ejecutar) {
  if (!id) return;
  const { rowCount } = await ejecutar("SELECT 1 FROM usuarios WHERE id = $1 AND rol = 'evaluador'", [id]);
  if (!rowCount) throw new ErrorHttp(400, 'El responsable debe ser un evaluador.');
}

router.param('id', (req, res, next, id) => {
  if (!idValido(id)) return res.status(404).json({ error: 'Solicitud no encontrada.' });
  next();
});

router.get('/', async (req, res) => {
  const { rows } = await query(`${SELECT_SOLICITUD} ORDER BY fecha_solicitud DESC, id DESC`);
  res.json(await conHistorial(rows));
});

router.get('/evaluaciones', async (req, res) => {
  const { rows } = await query(SELECT_EVALUACION);
  res.json(rows);
});

router.get('/:id', async (req, res) => {
  const solicitud = await buscarSolicitud(req.params.id);
  res.json({ ...solicitud, evaluacion: await buscarEvaluacion(solicitud.id) });
});

router.post('/', async (req, res) => {
  const errores = validarSolicitud(req.body ?? {});
  if (tieneErrores(errores)) throw new ErrorHttp(400, 'Revisa los datos de la solicitud.', errores);

  const solicitud = await transaccion(async (ejecutar) => {
    const existe = await ejecutar('SELECT 1 FROM candidatos WHERE id = $1 FOR KEY SHARE', [req.body.candidatoId]);
    if (!existe.rowCount) throw new ErrorHttp(400, 'El candidato seleccionado no existe.');
    await verificarEvaluador(req.body.responsableId, ejecutar);
    return insertarSolicitud(req.body, req.usuario.nombre, ejecutar);
  });
  res.status(201).json(solicitud);
});

router.put('/:id', soloRol('analista'), async (req, res) => {
  const { id } = req.params;
  const solicitud = await transaccion(async (ejecutar) => {
    const actual = await buscarSolicitud(id, ejecutar, true);
    const datos = { ...actual, ...req.body };
    const errores = validarAsignacion(datos);
    if (tieneErrores(errores)) throw new ErrorHttp(400, 'Revisa la asignación.', errores);
    const { responsableId, fechaEntrevista, observaciones } = datos;
    const horario = datosDeHorario(req.body ?? {});
    if (actual.etapa !== 'recibida' && (!responsableId || !fechaEntrevista)) {
      throw new ErrorHttp(400, 'Esta etapa requiere contar con un evaluador y fecha de entrevista.');
    }
    if (horario?.hora && !fechaEntrevista) throw new ErrorHttp(400, 'La hora necesita una fecha de entrevista.');
    if (horario && !horario.hora && actual.horaEntrevista && actual.etapa !== 'recibida') {
      throw new ErrorHttp(400, 'Para quitar la hora de una entrevista, vuelve primero a Evaluación recibida.');
    }
    await verificarEvaluador(responsableId, ejecutar);
    await ejecutar('UPDATE solicitudes SET responsable_id = $1, fecha_entrevista = $2, observaciones = $3 WHERE id = $4',
      [responsableId || null, fechaEntrevista || null, observaciones ?? '', id]);
    await guardarHorario(ejecutar, id, horario, req.usuario.id);
    const cambio = actual.responsableId !== responsableId || actual.fechaEntrevista !== fechaEntrevista ||
      (horario && (horario.hora !== actual.horaEntrevista || horario.duracion !== actual.duracionMinutos));
    if (actual.etapa === 'agendada' && cambio) {
      await confirmarCalendario(ejecutar, { ...actual, fechaEntrevista });
    }
    return buscarSolicitud(id, ejecutar);
  });
  res.json(solicitud);
});

router.patch('/:id/etapa', async (req, res) => {
  const { id } = req.params;
  const { etapa, comentario = '' } = req.body ?? {};
  if (typeof comentario !== 'string' || comentario.trim().length > 200) {
    throw new ErrorHttp(400, 'El comentario debe tener hasta 200 caracteres.');
  }
  const resultado = await transaccion(async (ejecutar) => {
    const solicitud = await buscarSolicitud(id, ejecutar, true);
    if (req.usuario.rol === 'evaluador' && solicitud.responsableId !== req.usuario.id) {
      throw new ErrorHttp(403, 'Solo el evaluador responsable puede cambiar esta etapa.');
    }
    const evaluacion = await buscarEvaluacion(id, ejecutar);
    const error = validarCambioEtapa(solicitud, etapa, evaluacion);
    if (error) throw new ErrorHttp(400, error);
    if (etapa === 'agendada' && solicitud.etapa === 'recibida' &&
        solicitud.calendarioDisponible && !solicitud.horaEntrevista) {
      throw new ErrorHttp(400, 'Indica la hora de entrevista para enviar la invitación de Google Calendar.');
    }

    await ejecutar('UPDATE solicitudes SET etapa = $1 WHERE id = $2', [etapa, id]);
    await registrarEtapa(ejecutar, id, etapa, comentario.trim() || 'Cambio de etapa', req.usuario.nombre);
    if (evaluacion) {
      await ejecutar('UPDATE evaluaciones SET estado = $1 WHERE solicitud_id = $2',
        [etapa === 'enviado' ? 'Finalizada' : 'En proceso', id]);
    }
    if (etapa === 'agendada' && solicitud.etapa === 'recibida') {
      await confirmarCalendario(ejecutar, solicitud, { eventoNuevo: true });
    }
    if (etapa === 'recibida') await cancelarCalendario(ejecutar, id);
    if (etapa === 'enviado') await avisarEvaluacionFinalizada(ejecutar, solicitud);
    return { solicitud: await buscarSolicitud(id, ejecutar), evaluacion: await buscarEvaluacion(id, ejecutar) };
  });
  res.json(resultado);
});

router.post('/:id/calendario/reintentar', soloRol('analista'), async (req, res) => {
  await buscarSolicitud(req.params.id);
  await reintentarFallidos(query, 'calendario:' + req.params.id);
  res.status(204).end();
});

router.put('/:id/evaluacion', soloRol('evaluador'), async (req, res) => {
  const { id } = req.params;
  const errores = validarEvaluacion(req.body ?? {});
  if (tieneErrores(errores)) throw new ErrorHttp(400, 'Revisa los datos de la evaluación.', errores);
  const evaluacion = await transaccion(async (ejecutar) => {
    const solicitud = await buscarSolicitud(id, ejecutar, true);
    if (solicitud.responsableId !== req.usuario.id) {
      throw new ErrorHttp(403, 'Solo el evaluador responsable puede registrar esta evaluación.');
    }
    if (!['realizada', 'enviado'].includes(solicitud.etapa)) {
      throw new ErrorHttp(400, 'La evaluación se registra después de realizar la entrevista.');
    }

    const { fechaEvaluacion, resultado, observaciones } = req.body;
    const estado = solicitud.etapa === 'enviado' ? 'Finalizada' : 'En proceso';
    await ejecutar(
      `INSERT INTO evaluaciones (solicitud_id, fecha_evaluacion, resultado, observaciones, estado)
       VALUES ($1, $2, $3, $4, $5)
       ON CONFLICT (solicitud_id)
       DO UPDATE SET fecha_evaluacion = $2, resultado = $3, observaciones = $4, estado = $5`,
      [id, fechaEvaluacion, resultado, observaciones.trim(), estado]
    );
    return buscarEvaluacion(id, ejecutar);
  });
  res.json(evaluacion);
});

export default router;
