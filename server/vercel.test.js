// Pruebas del punto de entrada de Vercel (api/index.js): configuración obligatoria,
// origen detrás del proxy HTTPS, cola de integraciones y ruta del Cron.
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import request from 'supertest';
import handler, { errorConfiguracion } from '../api/index.js';
import { cerrarDb, query } from './db.js';
import { cargarDemo, prepararDb } from './db/preparar.js';
import { encolar } from './services/outbox.js';
import { avisarNuevoPostulanteEquipo } from './services/avisos.js';

describe('configuración en Vercel', () => {
  it('exige DATABASE_URL y una clave JWT de producción', () => {
    expect(errorConfiguracion({})).toMatch(/DATABASE_URL/);
    expect(errorConfiguracion({ DATABASE_URL: 'postgresql://x' })).toBe('');
    vi.stubEnv('NODE_ENV', 'production');
    vi.stubEnv('JWT_SECRET', 'corta');
    expect(errorConfiguracion({ DATABASE_URL: 'postgresql://x' })).toMatch(/JWT_SECRET/);
    vi.unstubAllEnvs();
  });

  it('responde 500 sin exponer detalles si falta la base', async () => {
    const res = await request(handler).get('/api/salud');
    expect(res.status).toBe(500);
    expect(res.body.error).toMatch(/variables de entorno/);
  });

  it('usa el dominio de producción de Vercel en el enlace del aviso al equipo', async () => {
    const ejecutar = vi.fn();
    await avisarNuevoPostulanteEquipo(ejecutar, { id: 1, nombre: 'Ana', email: 'ana@example.test', telefono: '', cargo: 'Operario' },
      { CORREO_EQUIPO: 'equipo@example.test', VERCEL_PROJECT_PRODUCTION_URL: 'aquachile.vercel.app' });
    expect(JSON.stringify(ejecutar.mock.calls[0][1])).toContain('https://aquachile.vercel.app/postulaciones');
  });
});

describe('API en Vercel', () => {
  const esperas = [];
  beforeAll(async () => {
    // La base ya se abrió como embebida; la variable solo satisface la validación del punto de entrada.
    vi.stubEnv('DATABASE_URL', 'postgresql://prueba');
    vi.stubEnv('CRON_SECRET', 'secreto-cron');
    globalThis[Symbol.for('@vercel/request-context')] = { get: () => ({ waitUntil: (p) => esperas.push(p) }) };
    await prepararDb();
    await cargarDemo();
  });
  afterAll(async () => {
    delete globalThis[Symbol.for('@vercel/request-context')];
    vi.unstubAllEnvs();
    await Promise.all(esperas);
    await cerrarDb();
  });

  it('acepta escrituras del mismo sitio detrás del proxy HTTPS', async () => {
    const agente = request.agent(handler);
    const login = await agente.post('/api/auth/login').set('Host', 'aquachile.vercel.app')
      .set('X-Forwarded-Proto', 'https').set('Origin', 'https://aquachile.vercel.app')
      .send({ email: 'paula.herrera@demo.cl', password: 'Aqua2026' });
    expect(login.status).toBe(200);
    const ajeno = await request(handler).post('/api/auth/login').set('Host', 'aquachile.vercel.app')
      .set('X-Forwarded-Proto', 'https').set('Origin', 'https://otro-sitio.example')
      .send({ email: 'paula.herrera@demo.cl', password: 'Aqua2026' });
    expect(ajeno.status).toBe(403);
  });

  it('procesa la cola al terminar cada petición mediante waitUntil', async () => {
    const antes = esperas.length;
    expect((await request(handler).get('/api/salud')).status).toBe(200);
    expect(esperas.length).toBeGreaterThan(antes);
    await Promise.all(esperas);
  });

  it('protege la ruta del Cron con CRON_SECRET y procesa las tareas pendientes', async () => {
    await encolar(query, 'correo', 'prueba-cron', 'correo:prueba-cron', { para: 'x@example.test' });
    expect((await request(handler).get('/api/integraciones/procesar')).status).toBe(401);
    expect((await request(handler).get('/api/integraciones/procesar').set('Authorization', 'Bearer otro')).status).toBe(401);
    const res = await request(handler).get('/api/integraciones/procesar').set('Authorization', 'Bearer secreto-cron');
    expect(res.status).toBe(200);
    expect(res.body).toEqual({ procesadas: expect.any(Number) });
  });
});
