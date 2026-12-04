// Datos de presentación sobre una base real: no tocan las cuentas existentes y no se duplican.
import { afterAll, beforeAll, expect, it } from 'vitest';
import request from 'supertest';
import bcrypt from 'bcryptjs';
import app from './app.js';
import { cerrarDb, query } from './db.js';
import { cargarPresentacion, prepararDb } from './db/preparar.js';

beforeAll(async () => {
  await prepararDb();
  await query("INSERT INTO usuarios (nombre, email, password_hash, rol) VALUES ('Paula Herrera', 'paula.herrera.aqua@gmail.com', $1, 'analista')",
    [await bcrypt.hash('ClaveReal2026', 10)]);
});
afterAll(cerrarDb);

it('carga cuentas, casos en todas las etapas y ofertas sin cambiar la cuenta real de Paula', async () => {
  const primera = await cargarPresentacion({ password: 'Presenta2026' });
  expect(primera).toEqual({ cuentasNuevas: ['rodrigo.lagos@demo.cl', 'camila.rojas@demo.cl', 'diego.munoz@demo.cl', 'fernanda.soto@demo.cl'],
    casos: true, ofertas: 5 });

  const conteo = async (tabla) => (await query(`SELECT COUNT(*)::int AS n FROM ${tabla}`)).rows[0].n;
  expect([await conteo('usuarios'), await conteo('candidatos'), await conteo('solicitudes'), await conteo('evaluaciones')]).toEqual([5, 12, 12, 7]);
  const { rows: etapas } = await query('SELECT DISTINCT etapa FROM solicitudes ORDER BY etapa');
  expect(etapas.map((e) => e.etapa)).toEqual(['agendada', 'enviado', 'realizada', 'recibida']);
  const { rows: correos } = await query('SELECT email FROM candidatos');
  expect(correos.every((c) => c.email.endsWith('@example.com'))).toBe(true);

  // Paula conserva su contraseña; las cuentas nuevas usan la de la presentación
  expect((await request(app).post('/api/auth/login').send({ email: 'paula.herrera.aqua@gmail.com', password: 'ClaveReal2026' })).status).toBe(200);
  expect((await request(app).post('/api/auth/login').send({ email: 'paula.herrera.aqua@gmail.com', password: 'Presenta2026' })).status).toBe(401);
  expect((await request(app).post('/api/auth/login').send({ email: 'camila.rojas@demo.cl', password: 'Presenta2026' })).status).toBe(200);

  // Las solicitudes de Paula quedan asignadas a las evaluadoras del equipo
  const { rows: [asignadas] } = await query(`SELECT COUNT(*)::int AS n FROM solicitudes s JOIN usuarios u ON u.id = s.responsable_id
    WHERE u.email = 'camila.rojas@demo.cl'`);
  expect(asignadas.n).toBe(4);

  const publicadas = await request(app).get('/api/publico/ofertas').query({ q: 'supervisor de producción' });
  expect(publicadas.body.map((o) => o.cargo)).toContain('Supervisor de producción');

  expect(await cargarPresentacion({ password: 'Otra2026x' })).toEqual({ cuentasNuevas: [], casos: false, ofertas: 0 });
  expect(await conteo('solicitudes')).toBe(12);
});
