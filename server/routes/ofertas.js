import { Router } from 'express';
import { query, transaccion } from '../db.js';
import { DESCRIPCION_MODELO, sugerirPreguntas } from '../modeloEntrevista.js';
import { soloRol } from '../middleware/auth.js';
import { CAMPOS_OFERTA, validarOferta } from '../../src/utils/reclutamiento.js';
import { idValido, tieneErrores } from '../../src/utils/validaciones.js';

export const SELECT_OFERTA = `SELECT id, cargo, familia_cargo AS "familiaCargo", ubicacion, modalidad,
  fecha_publicacion AS "fechaPublicacion", publicada, cupos, descripcion, funciones, requisitos, beneficios, sueldo,
  cerrada_en AS "cerradaEn", motivo_cierre AS "motivoCierre" FROM ofertas`;

export const MOTIVOS_CIERRE = ['sin_cupos', 'administrativa'];

const columnas = ['cargo', 'familia_cargo', 'ubicacion', 'modalidad', 'cupos', 'sueldo',
  'descripcion', 'funciones', 'requisitos', 'beneficios'];
const router = Router();
export const ofertasPublicas = Router();

export function validarIdOferta(req, res, next, id) {
  if (!idValido(id)) return res.status(404).json({ error: 'Oferta no encontrada.' });
  next();
}

router.param('id', validarIdOferta);
ofertasPublicas.param('id', validarIdOferta);

ofertasPublicas.get('/', async (req, res) => {
  const { q = '', categoria = '' } = req.query;
  if (typeof q !== 'string' || q.length > 100 || typeof categoria !== 'string' || categoria.length > 50) {
    return res.status(400).json({ error: 'Los filtros no tienen un formato válido.' });
  }
  const plegar = (campo) => `translate(lower(${campo}), 'áéíóúü', 'aeiouu')`;
  const { rows } = await query(
    `${SELECT_OFERTA} WHERE publicada AND ($1 = '' OR familia_cargo = $1)
       AND strpos(${plegar("cargo || ' ' || ubicacion || ' ' || descripcion")}, ${plegar('$2::text')}) > 0
       ORDER BY fecha_publicacion DESC, id DESC`,
    [categoria, q.trim()]
  );
  res.json(rows);
});

ofertasPublicas.get('/:id', async (req, res) => {
  const { rows: [oferta] } = await query(`${SELECT_OFERTA} WHERE id = $1 AND publicada`, [req.params.id]);
  if (!oferta) return res.status(404).json({ error: 'Oferta no encontrada.' });
  res.json(oferta);
});

router.use(soloRol('analista'));

router.get('/', async (req, res) => {
  // El panel interno muestra cuántas postulaciones tiene cada oferta para decidir si cerrarla por cupos
  const { rows } = await query(`SELECT o.*, (SELECT count(*)::int FROM postulaciones p WHERE p.oferta_id = o.id) AS postulaciones
    FROM (${SELECT_OFERTA}) o ORDER BY o.id DESC`);
  res.json(rows);
});

router.get('/:id', async (req, res) => {
  const { rows: [oferta] } = await query(`${SELECT_OFERTA} WHERE id = $1`, [req.params.id]);
  if (!oferta) return res.status(404).json({ error: 'Oferta no encontrada.' });
  res.json(oferta);
});

function validarDatos(req, res, next) {
  const datos = req.body ?? {};
  const errores = validarOferta(datos);
  if (tieneErrores(errores)) return res.status(400).json({ error: 'Revisa los datos de la oferta.', errores });
  req.valoresOferta = CAMPOS_OFERTA.map(({ campo }) => campo === 'cupos' ? Number(datos[campo]) : datos[campo].trim());
  next();
}

router.post('/', validarDatos, async (req, res) => {
  const { rows: [{ id }] } = await query(
    `INSERT INTO ofertas (${columnas.join(', ')}) VALUES (${columnas.map((_, i) => '$' + (i + 1)).join(', ')}) RETURNING id`,
    req.valoresOferta
  );
  const { rows: [oferta] } = await query(`${SELECT_OFERTA} WHERE id = $1`, [id]);
  res.status(201).location(`/api/ofertas/${id}`).json(oferta);
});

router.put('/:id', validarDatos, async (req, res) => {
  const oferta = await transaccion(async (query) => {
    const { rowCount } = await query(
      `UPDATE ofertas SET ${columnas.map((columna, i) => columna + ' = $' + (i + 1)).join(', ')} WHERE id = $11`,
      [...req.valoresOferta, req.params.id]
    );
    if (!rowCount) return null;
    const { rows } = await query(`${SELECT_OFERTA} WHERE id = $1`, [req.params.id]);
    return rows[0];
  });
  if (!oferta) return res.status(404).json({ error: 'Oferta no encontrada.' });
  res.json(oferta);
});

router.patch('/:id/publicacion', async (req, res) => {
  const { publicada } = req.body ?? {};
  if (typeof publicada !== 'boolean') return res.status(400).json({ error: 'Indica si la oferta debe publicarse.' });
  const oferta = await transaccion(async (query) => {
    const { rows: [cerrada] } = await query('SELECT cerrada_en FROM ofertas WHERE id = $1 FOR UPDATE', [req.params.id]);
    if (publicada && cerrada?.cerrada_en) return 'cerrada';
    const { rowCount } = await query(
      `UPDATE ofertas SET fecha_publicacion = CASE
         WHEN $1::boolean AND NOT publicada THEN CURRENT_DATE ELSE fecha_publicacion END,
         publicada = $1 WHERE id = $2`,
      [publicada, req.params.id]
    );
    if (!rowCount) return null;
    const { rows } = await query(`${SELECT_OFERTA} WHERE id = $1`, [req.params.id]);
    return rows[0];
  });
  if (oferta === 'cerrada') return res.status(409).json({ error: 'La oferta está cerrada. Reábrela antes de publicarla.' });
  if (!oferta) return res.status(404).json({ error: 'Oferta no encontrada.' });
  res.json(oferta);
});

// PATCH /api/ofertas/:id/cierre: { motivo: 'sin_cupos' | 'administrativa' } cierra la oferta y la retira
// del portal; { motivo: null } la reabre como despublicada para volver a publicarla cuando corresponda.
router.patch('/:id/cierre', async (req, res) => {
  const { motivo } = req.body ?? {};
  if (motivo !== null && !MOTIVOS_CIERRE.includes(motivo)) {
    return res.status(400).json({ error: 'Indica el motivo del cierre: falta de cupos o decisión administrativa.' });
  }
  const oferta = await transaccion(async (query) => {
    const { rowCount } = await query(
      `UPDATE ofertas SET motivo_cierre = $1::varchar,
         cerrada_en = CASE WHEN $1::varchar IS NULL THEN NULL ELSE COALESCE(cerrada_en, NOW()) END,
         publicada = CASE WHEN $1::varchar IS NULL THEN publicada ELSE FALSE END
       WHERE id = $2`,
      [motivo, req.params.id]
    );
    if (!rowCount) return null;
    const { rows } = await query(`${SELECT_OFERTA} WHERE id = $1`, [req.params.id]);
    return rows[0];
  });
  if (!oferta) return res.status(404).json({ error: 'Oferta no encontrada.' });
  res.json(oferta);
});

router.delete('/:id', async (req, res) => {
  const { rowCount } = await query(
    `DELETE FROM ofertas WHERE id = $1 AND NOT publicada
       AND NOT EXISTS (SELECT 1 FROM postulaciones WHERE oferta_id = $1)`,
    [req.params.id]
  );
  if (rowCount) return res.status(204).end();
  const existe = await query('SELECT 1 FROM ofertas WHERE id = $1', [req.params.id]);
  if (!existe.rowCount) return res.status(404).json({ error: 'Oferta no encontrada.' });
  res.status(409).json({ error: 'Solo puedes eliminar ofertas despublicadas que no tengan postulaciones.' });
});

router.get('/:id/preguntas', async (req, res) => {
  const { rows: [oferta] } = await query(`${SELECT_OFERTA} WHERE id = $1`, [req.params.id]);
  if (!oferta) return res.status(404).json({ error: 'Oferta no encontrada.' });
  res.json({ ...DESCRIPCION_MODELO, sugerencias: sugerirPreguntas(oferta) });
});

export default router;
