import { readFile } from 'node:fs/promises';
import { afterAll, expect, it } from 'vitest';
import { cerrarDb, ejecutarSchema, query } from '../db.js';
import { prepararDb } from './preparar.js';

afterAll(cerrarDb);

it('agrega EA3 y conserva datos, permisos y triggers de una base existente', async () => {
  await ejecutarSchema(await readFile(new URL('./schema.sql', import.meta.url), 'utf8'));
  await query('ALTER TABLE usuarios DISABLE ROW LEVEL SECURITY');
  await query(
    'INSERT INTO usuarios (nombre, email, password_hash, rol) VALUES ($1, $2, $3, $4)',
    ['Usuario anterior', 'anterior@example.test', 'hash-ficticio', 'analista']
  );
  const esquemaOriginal = () => query(`
    SELECT r.relname, r.relrowsecurity, r.relacl,
           ARRAY(SELECT pg_get_triggerdef(t.oid) FROM pg_trigger t
             WHERE t.tgrelid = r.oid ORDER BY t.tgname) AS triggers
    FROM pg_class r JOIN pg_namespace n ON n.oid = r.relnamespace
    WHERE n.nspname = current_schema() AND r.relname IN ('usuarios', 'candidatos', 'solicitudes')
    ORDER BY r.relname`);
  const original = (await esquemaOriginal()).rows;
  const usuarios = (await query('SELECT * FROM usuarios ORDER BY id')).rows;

  await prepararDb();
  await prepararDb();

  expect((await esquemaOriginal()).rows).toEqual(original);
  expect((await query('SELECT * FROM usuarios ORDER BY id')).rows).toEqual(usuarios);
  expect((await query(`SELECT relname FROM pg_class WHERE relrowsecurity
    AND relname IN ('sesiones', 'ofertas', 'postulaciones', 'contenedores_cv', 'archivos_cv')`)).rows).toHaveLength(5);
});
