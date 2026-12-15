import { randomUUID } from 'node:crypto';
import { query } from '../db.js';
import { ErrorHttp } from '../http.js';
import { REGEX_EMAIL } from '../../src/utils/validaciones.js';
import { encolar } from './outbox.js';

export const zonaEntrevistas = (env = process.env) => env.GOOGLE_CALENDAR_TIME_ZONE || 'America/Santiago';

export function datosDeHorario(datos) {
  if (!Object.hasOwn(datos, 'horaEntrevista')) return null;
  const { horaEntrevista, duracionMinutos = 60 } = datos;
  if (horaEntrevista === '' || horaEntrevista == null) return { hora: '', duracion: 60 };
  if (typeof horaEntrevista !== 'string' || !/^([01]\d|2[0-3]):[0-5]\d$/.test(horaEntrevista)) {
    throw new ErrorHttp(400, 'Indica una hora válida para la entrevista.');
  }
  if (!Number.isInteger(duracionMinutos) || duracionMinutos < 15 || duracionMinutos > 240) {
    throw new ErrorHttp(400, 'La entrevista debe durar entre 15 y 240 minutos.');
  }
  return { hora: horaEntrevista, duracion: duracionMinutos };
}

export async function guardarHorario(ejecutar, solicitudId, horario, analistaId) {
  if (!horario) return;
  if (!horario.hora) {
    await ejecutar('UPDATE agenda_entrevistas SET hora = NULL, duracion = NULL WHERE solicitud_id = $1', [solicitudId]);
    return;
  }
  await ejecutar(`INSERT INTO agenda_entrevistas (solicitud_id, hora, duracion, analista_id)
    VALUES ($1, $2, $3, $4) ON CONFLICT (solicitud_id)
    DO UPDATE SET hora = EXCLUDED.hora, duracion = EXCLUDED.duracion`,
  [solicitudId, horario.hora, horario.duracion, analistaId]);
}

export async function confirmarCalendario(ejecutar, solicitud, { eventoNuevo = false } = {}) {
  const { rows: [horario] } = await ejecutar(
    `SELECT a.hora, a.duracion, a.evento_id, solicitante.email AS analista_email,
       evaluador.email AS evaluador_email, COALESCE(p.email, c.email) AS candidato_email
     FROM agenda_entrevistas a
     JOIN solicitudes s ON s.id = a.solicitud_id
     JOIN candidatos c ON c.id = s.candidato_id
     JOIN usuarios solicitante ON solicitante.id = a.analista_id
     LEFT JOIN usuarios evaluador ON evaluador.id = s.responsable_id
     LEFT JOIN postulaciones p ON p.solicitud_id = s.id
     WHERE a.solicitud_id = $1`, [solicitud.id]
  );
  if (!horario?.hora) return;
  const fecha = solicitud.fechaEntrevista;
  // Con CORREO_EQUIPO, el equipo recibe la invitación en su correo real en vez de las cuentas internas
  const equipo = process.env.CORREO_EQUIPO;
  const participantes = equipo ? [equipo, horario.candidato_email]
    : [horario.analista_email, horario.evaluador_email, horario.candidato_email];
  if (!fecha || participantes.some((email) => !REGEX_EMAIL.test(email ?? ''))) {
    throw new ErrorHttp(400, 'La invitación necesita fecha y correos válidos del postulante, evaluador y analista.');
  }
  const inicio = fecha + 'T' + horario.hora + ':00';
  const fin = new Date(Date.parse(inicio + 'Z') + horario.duracion * 60_000).toISOString().slice(0, 19);
  const timeZone = zonaEntrevistas();
  const revision = randomUUID();
  const eventoId = eventoNuevo || !horario.evento_id ? 'ac' + randomUUID().replaceAll('-', '') : horario.evento_id;
  const evento = {
    summary: 'Entrevista AquaChile · ' + solicitud.cargo,
    description: 'Entrevista de selección AquaChile.',
    start: { dateTime: inicio, timeZone },
    end: { dateTime: fin, timeZone },
    attendees: [...new Set(participantes.map((email) => email.trim().toLowerCase()))].map((email) => ({ email })),
    guestsCanInviteOthers: false,
    guestsCanSeeOtherGuests: false,
    visibility: 'private',
    extendedProperties: { private: { aquachileRevision: revision } },
    conferenceData: { createRequest: { requestId: eventoId, conferenceSolutionKey: { type: 'hangoutsMeet' } } },
  };
  const grupo = 'calendario:' + solicitud.id;
  await ejecutar('UPDATE agenda_entrevistas SET revision = $2, evento_id = $3 WHERE solicitud_id = $1',
    [solicitud.id, revision, eventoId]);
  await encolar(ejecutar, 'calendario', grupo, grupo + ':' + revision, {
    accion: 'agendar', solicitudId: solicitud.id, revision, eventoId, evento,
  });
}

export async function cancelarCalendario(ejecutar, solicitudId) {
  const { rows: [agenda] } = await ejecutar('SELECT evento_id FROM agenda_entrevistas WHERE solicitud_id = $1', [solicitudId]);
  if (!agenda?.evento_id) return;
  const revision = randomUUID();
  const grupo = 'calendario:' + solicitudId;
  await ejecutar('UPDATE agenda_entrevistas SET revision = $2, url = NULL, url_meet = NULL, evento_id = NULL WHERE solicitud_id = $1',
    [solicitudId, revision]);
  await encolar(ejecutar, 'calendario', grupo, grupo + ':' + revision, {
    accion: 'cancelar', solicitudId: Number(solicitudId), revision, eventoId: agenda.evento_id,
  });
}

export async function actualizarGoogleCalendar(datos, servicios) {
  if (datos.accion === 'cancelar') return servicios.cancelar(datos.eventoId);
  const { rows: [agenda] } = await query('SELECT revision FROM agenda_entrevistas WHERE solicitud_id = $1', [datos.solicitudId]);
  if (agenda?.revision !== datos.revision) return;
  const evento = await servicios.agendar(datos.eventoId, datos.evento);
  const enlaceGoogle = /^https:\/\/(?:calendar\.google\.com\/|www\.google\.com\/calendar\/)/;
  const url = enlaceGoogle.test(evento.htmlLink ?? '') ? evento.htmlLink : null;
  await query('UPDATE agenda_entrevistas SET url = $3, url_meet = $4 WHERE solicitud_id = $1 AND revision = $2',
    [datos.solicitudId, datos.revision, url, enlaceMeet(evento)]);
}

/** Extrae el enlace de Google Meet del evento; solo acepta direcciones de meet.google.com. */
export function enlaceMeet(evento) {
  const video = evento?.conferenceData?.entryPoints?.find(({ entryPointType }) => entryPointType === 'video')?.uri;
  const enlace = evento?.hangoutLink ?? video;
  return /^https:\/\/meet\.google\.com\/[a-z0-9-]+$/i.test(enlace ?? '') ? enlace : null;
}
