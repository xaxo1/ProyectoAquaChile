import 'dotenv/config';
import { mkdir } from 'node:fs/promises';
import path from 'node:path';
import { crearPoolSupabase } from './services/supabase.js';

const parseFecha = (valor) => valor;
const pool = crearPoolSupabase(process.env.DATABASE_URL);
let local;

async function abrirLocal() {
  const dir = process.env.DB_LOCAL_DIR || './.data/postgresql';
  if (dir !== 'memory://') await mkdir(path.resolve(dir), { recursive: true });
  // Se carga solo si no hay DATABASE_URL: en Vercel nunca se usa la base embebida.
  const { PGlite } = await import('@electric-sql/pglite');
  return PGlite.create(dir, { parsers: { 1082: parseFecha } });
}

const postgresLocal = () => (local ??= abrirLocal());

export async function query(texto, valores) {
  if (pool) return pool.query(texto, valores);
  return (await postgresLocal()).query(texto, valores);
}

export async function ejecutarSchema(sql) {
  if (pool) return pool.query(sql);
  return (await postgresLocal()).exec(sql);
}

export async function transaccion(operacion) {
  if (!pool) return (await postgresLocal()).transaction((tx) => operacion(tx.query.bind(tx)));
  const cliente = await pool.connect();
  try {
    await cliente.query('BEGIN');
    const resultado = await operacion(cliente.query.bind(cliente));
    await cliente.query('COMMIT');
    return resultado;
  } catch (error) {
    await cliente.query('ROLLBACK');
    throw error;
  } finally {
    cliente.release();
  }
}

export async function cerrarDb() {
  if (pool) return pool.end();
  if (local) {
    await (await local).close();
    local = undefined;
  }
}
