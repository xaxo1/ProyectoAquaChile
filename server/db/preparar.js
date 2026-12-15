import { readFile } from 'node:fs/promises';
import bcrypt from 'bcryptjs';
import { ejecutarSchema, query, transaccion } from '../db.js';
import { ETAPAS } from '../../src/data/catalogos.js';
import * as datos from './datosPrueba.js';

const tablasBase = ['usuarios', 'candidatos', 'solicitudes', 'evaluaciones', 'historial_etapas'];
const tablasEA3 = ['sesiones', 'ofertas', 'postulaciones', 'contenedores_cv', 'archivos_cv'];
const tablasIntegraciones = ['integracion_tareas', 'postulacion_seguimiento', 'agenda_entrevistas',
  'drive_carpetas', 'drive_documentos'];

export async function prepararDb() {
  const { rows } = await query(`
    SELECT table_name FROM information_schema.tables
    WHERE table_schema = current_schema() AND table_type = 'BASE TABLE'`);
  const tablas = new Set(rows.map(({ table_name }) => table_name));
  const grupos = [[tablasBase, './schema.sql'], [tablasEA3, './schema-ea3.sql'],
    [tablasIntegraciones, './schema-integraciones.sql']];
  for (const [grupo] of grupos) {
    const presentes = grupo.filter((tabla) => tablas.has(tabla));
    if (presentes.length && presentes.length !== grupo.length) {
      throw new Error('El esquema de AquaChile está incompleto. Faltan: ' +
        grupo.filter((tabla) => !tablas.has(tabla)).join(', '));
    }
  }
  for (const [grupo, archivo] of grupos) {
    if (!tablas.has(grupo[0])) {
      await ejecutarSchema(await readFile(new URL(archivo, import.meta.url), 'utf8'));
    }
  }
  // Migración EFT: enlace de Google Meet de la entrevista (bases creadas antes de este cambio)
  await ejecutarSchema('ALTER TABLE agenda_entrevistas ADD COLUMN IF NOT EXISTS url_meet TEXT');
  // Migración EFT: cierre de ofertas por falta de cupos o decisión administrativa
  await ejecutarSchema(`ALTER TABLE ofertas ADD COLUMN IF NOT EXISTS cerrada_en TIMESTAMPTZ;
    ALTER TABLE ofertas ADD COLUMN IF NOT EXISTS motivo_cierre VARCHAR(20)
      CHECK (motivo_cierre IN ('sin_cupos', 'administrativa'))`);
}

export async function cargarDemo() {
  const hash = await bcrypt.hash(datos.PASSWORD_PRUEBA, 10);
  await transaccion(async (query) => {
    await query('LOCK TABLE usuarios IN SHARE ROW EXCLUSIVE MODE');
    const existentes = await query('SELECT id FROM usuarios LIMIT 1');
    if (existentes.rows.length) return;

    const idUsuario = {};
    for (const u of datos.usuarios) {
      const { rows } = await query(
        'INSERT INTO usuarios (nombre, email, password_hash, rol) VALUES ($1, $2, $3, $4) RETURNING id',
        [u.nombre, u.email, hash, u.rol]
      );
      idUsuario[u.clave] = rows[0].id;
    }
    await cargarCasos(query, idUsuario);
    await cargarOfertas(query, datos.ofertas);
  });
}

/**
 * Datos para la presentación sobre una base real (local o Supabase): agrega cuentas del equipo,
 * candidatos con solicitudes en todas las etapas, evaluaciones y ofertas publicadas.
 * - Las cuentas que ya existen no se modifican (se conserva su contraseña).
 * - Paula usa el correo real del equipo (`emailAnalista`).
 * - Si los casos ya se cargaron antes, no se duplican.
 * Devuelve qué se agregó.
 */
export async function cargarPresentacion({ password, emailAnalista = datos.EMAIL_ANALISTA_PRESENTACION }) {
  const hash = await bcrypt.hash(password, 10);
  return transaccion(async (query) => {
    await query('LOCK TABLE usuarios IN SHARE ROW EXCLUSIVE MODE');
    const resumen = { cuentasNuevas: [], casos: false, ofertas: 0 };
    const idUsuario = {};
    for (const u of datos.usuarios) {
      const email = u.clave === 'paula' ? emailAnalista.toLowerCase() : u.email;
      const { rows: [nueva] } = await query(
        `INSERT INTO usuarios (nombre, email, password_hash, rol) VALUES ($1, $2, $3, $4)
         ON CONFLICT (email) DO NOTHING RETURNING id`, [u.nombre, email, hash, u.rol]);
      if (nueva) resumen.cuentasNuevas.push(email);
      idUsuario[u.clave] = nueva?.id ?? (await query('SELECT id FROM usuarios WHERE email = $1', [email])).rows[0].id;
    }

    const { rows: previos } = await query('SELECT 1 FROM candidatos WHERE email = $1', [datos.candidatos[0].email]);
    if (!previos.length) {
      await cargarCasos(query, idUsuario);
      resumen.casos = true;
    }
    const { rows: cargos } = await query('SELECT lower(cargo) AS cargo FROM ofertas');
    const existentes = new Set(cargos.map((o) => o.cargo));
    const nuevas = [...datos.ofertasPresentacion, ...datos.ofertas].filter(([cargo]) => !existentes.has(cargo.toLowerCase()));
    await cargarOfertas(query, nuevas);
    resumen.ofertas = nuevas.length;
    return resumen;
  });
}

async function cargarCasos(query, idUsuario) {
  const idCandidato = {};
  for (const c of datos.candidatos) {
    const { rows } = await query(
      `INSERT INTO candidatos (nombre, email, telefono, cargo, familia_cargo, ubicacion, origen, fecha_registro)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8) RETURNING id`,
      [c.nombre, c.email, c.telefono, c.cargo, c.familiaCargo, c.ubicacion, c.origen, c.fechaRegistro]
    );
    idCandidato[c.clave] = rows[0].id;
  }

  const orden = ETAPAS.map((e) => e.id);
  const idSolicitud = {};
  for (const s of datos.solicitudes) {
    const candidato = datos.candidatos.find((c) => c.clave === s.candidato);
    const { rows } = await query(
      `INSERT INTO solicitudes (candidato_id, cargo, familia_cargo, ubicacion, analista, responsable_id,
         etapa, fecha_solicitud, fecha_entrevista, observaciones)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10) RETURNING id`,
      [idCandidato[s.candidato], candidato.cargo, candidato.familiaCargo, candidato.ubicacion,
        s.analista, s.responsable ? idUsuario[s.responsable] : null, s.etapa,
        s.fechas[0], s.fechaEntrevista ?? null, s.observaciones ?? '']
    );
    idSolicitud[s.candidato] = rows[0].id;
    for (let i = 0; i <= orden.indexOf(s.etapa); i++) {
      await query(
        `INSERT INTO historial_etapas (solicitud_id, etapa, fecha, comentario, usuario)
         VALUES ($1, $2, $3, $4, $5)`,
        [rows[0].id, orden[i], s.fechas[i], i === 0 ? 'Solicitud creada' : 'Cambio de etapa', s.analista]
      );
    }
  }

  for (const e of datos.evaluaciones) {
    const solicitud = datos.solicitudes.find((s) => s.candidato === e.candidato);
    await query(
      `INSERT INTO evaluaciones (solicitud_id, fecha_evaluacion, resultado, observaciones, estado)
       VALUES ($1, $2, $3, $4, $5)`,
      [idSolicitud[e.candidato], e.fechaEvaluacion, e.resultado, e.observaciones,
        solicitud.etapa === 'enviado' ? 'Finalizada' : 'En proceso']
    );
  }
}

async function cargarOfertas(query, ofertas) {
  for (const oferta of ofertas) {
    await query(
      `INSERT INTO ofertas (cargo, familia_cargo, ubicacion, modalidad, fecha_publicacion, publicada,
         cupos, descripcion, funciones, requisitos, beneficios, sueldo)
       VALUES ($1, $2, $3, $4, CASE WHEN $5::boolean THEN CURRENT_DATE END, $5, $6, $7, $8, $9, $10, $11)`,
      oferta
    );
  }
}
