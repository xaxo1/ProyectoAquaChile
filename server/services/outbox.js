import { randomUUID } from 'node:crypto';
import { query } from '../db.js';
import { ErrorProveedor } from './comunicaciones.js';

const MAX_INTENTOS = 6;

export async function encolar(ejecutar, proveedor, grupo, clave, datos) {
  await ejecutar(
    `INSERT INTO integracion_tareas (proveedor, grupo, clave, datos)
     VALUES ($1, $2, $3, $4) ON CONFLICT (clave) DO NOTHING`,
    [proveedor, grupo, clave, datos]
  );
}

export async function reintentarFallidos(ejecutar, grupo) {
  await ejecutar(`
    UPDATE integracion_tareas SET estado = 'pendiente', intentos = 0, ultimo_error = NULL, disponible_en = NOW()
    WHERE grupo = $1 AND estado = 'fallo'`, [grupo]);
}

async function reservar(proveedores) {
  const { rows } = await query(`
    UPDATE integracion_tareas SET estado = 'procesando', intentos = intentos + 1,
      reserva = $2, reserva_hasta = NOW() + INTERVAL '3 minutes'
    WHERE id = (
      SELECT t.id FROM integracion_tareas t
      WHERE t.proveedor = ANY($1::text[])
        AND ((t.estado = 'pendiente' AND t.disponible_en <= NOW())
          OR (t.estado = 'procesando' AND t.reserva_hasta <= NOW()))
        AND NOT EXISTS (
          SELECT 1 FROM integracion_tareas antes WHERE antes.grupo = t.grupo
            AND antes.id < t.id AND antes.estado IN ('pendiente', 'procesando')
        )
      ORDER BY t.id LIMIT 1 FOR UPDATE SKIP LOCKED
    )
    RETURNING id, reserva, proveedor, clave, datos, intentos`, [proveedores, randomUUID()]);
  return rows[0];
}

export async function procesarIntegraciones(manejadores, limite = 10) {
  const proveedores = Object.keys(manejadores);
  if (!proveedores.length) return 0;
  let hechas = 0;
  for (; hechas < limite; hechas++) {
    const tarea = await reservar(proveedores);
    if (!tarea) break;
    try {
      await manejadores[tarea.proveedor](tarea.datos, tarea.clave);
      await query(`
        UPDATE integracion_tareas SET estado = 'enviado', reserva = NULL, reserva_hasta = NULL, ultimo_error = NULL
        WHERE id = $1 AND reserva = $2`, [tarea.id, tarea.reserva]);
    } catch (error) {
      const proveedor = error instanceof ErrorProveedor;
      const reintentar = (!proveedor || error.reintentable) && tarea.intentos < MAX_INTENTOS;
      await query(`
        UPDATE integracion_tareas SET estado = $3, reserva = NULL, reserva_hasta = NULL,
          ultimo_error = $4, disponible_en = NOW() + ($5::integer * INTERVAL '1 second')
        WHERE id = $1 AND reserva = $2`,
      [tarea.id, tarea.reserva, reintentar ? 'pendiente' : 'fallo',
        proveedor ? error.message : 'El servicio no pudo completar la operación.',
        Math.min(1800, 20 * 2 ** tarea.intentos)]);
    }
  }
  return hechas;
}

export function iniciarProcesador(manejadores, intervalo = 4000) {
  if (!Object.keys(manejadores).length) return async () => {};
  let tarea;
  const ejecutar = () => {
    tarea ??= procesarIntegraciones(manejadores)
      .catch(() => console.error('No se pudieron procesar las integraciones.'))
      .finally(() => { tarea = null; });
  };
  const timer = setInterval(ejecutar, intervalo);
  timer.unref();
  ejecutar();
  return async () => {
    clearInterval(timer);
    await tarea;
  };
}
