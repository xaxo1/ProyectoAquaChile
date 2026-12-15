import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import request from 'supertest';
import app from './app.js';
import { cerrarDb } from './db.js';
import { cargarDemo, prepararDb } from './db/preparar.js';
import {
  CLIENTE_SIMULADO, emitirTokenSimulado, entraSimuladoDisponible, ROLES_APP, validarTokenSimulado,
} from './services/entraSimulado.js';

const secreto = Buffer.alloc(32, 7);
const cuenta = { id: 1, email: 'paula.herrera@demo.cl', nombre: 'Paula Herrera', rol: 'analista' };
const reemplazarClaims = (token, cambios) => {
  const [cabecera, cuerpo] = token.split('.');
  const claims = { ...JSON.parse(Buffer.from(cuerpo, 'base64url').toString()), ...cambios };
  const nuevo = Buffer.from(JSON.stringify(claims)).toString('base64url');
  // se vuelve a firmar con el mismo secreto para comprobar cada regla de validación por separado
  return emitirFirmado(cabecera + '.' + nuevo);
};
let emitirFirmado;

beforeAll(async () => {
  await prepararDb();
  await cargarDemo();
  const { createHmac } = await import('node:crypto');
  emitirFirmado = (contenido) => contenido + '.' + createHmac('sha256', secreto).update(contenido).digest('base64url');
});
afterAll(cerrarDb);

describe('acceso corporativo simulado con Microsoft Entra ID', () => {
  it('abre sesión con el rol del App Role tras validar el ID token', async () => {
    const cliente = request.agent(app);
    expect((await cliente.get('/api/auth/corporativo')).body).toMatchObject({ disponible: true });
    expect((await cliente.post('/api/auth/corporativo').send({ email: 'no-es-correo' })).status).toBe(400);
    expect((await cliente.post('/api/auth/corporativo').send({})).status).toBe(400);
    const desconocida = await cliente.post('/api/auth/corporativo').send({ email: 'nadie@demo.cl' });
    expect(desconocida.status).toBe(401);
    expect(desconocida.body.error).toMatch(/directorio corporativo/);

    const ingreso = await cliente.post('/api/auth/corporativo').send({ email: ' Camila.Rojas@demo.cl ' });
    expect(ingreso.status).toBe(200);
    expect(ingreso.headers['set-cookie'][0]).toMatch(/HttpOnly/);
    expect(ingreso.body.usuario).toMatchObject({ email: 'camila.rojas@demo.cl', rol: 'evaluador' });
    expect(ingreso.body.usuario.password_hash).toBeUndefined();
    expect(ingreso.body.reclamaciones).toMatchObject({ aud: CLIENTE_SIMULADO, roles: [ROLES_APP.evaluador] });
    expect((await cliente.get('/api/auth/perfil')).body.email).toBe('camila.rojas@demo.cl');
  });

  it('queda deshabilitado en producción salvo que se active', async () => {
    expect(entraSimuladoDisponible({ NODE_ENV: 'production' })).toBe(false);
    expect(entraSimuladoDisponible({ NODE_ENV: 'production', ENTRA_SIMULADO: 'true' })).toBe(true);
    expect(entraSimuladoDisponible({ NODE_ENV: 'development', ENTRA_SIMULADO: 'false' })).toBe(false);
    const anterior = process.env.NODE_ENV;
    process.env.NODE_ENV = 'production';
    try {
      expect((await request(app).post('/api/auth/corporativo').send({ email: 'paula.herrera@demo.cl' })).status).toBe(404);
      expect((await request(app).get('/api/auth/corporativo')).body.disponible).toBe(false);
    } finally {
      process.env.NODE_ENV = anterior;
    }
  });

  it('rechaza tokens alterados, de otro inquilino, vencidos o sin rol', () => {
    const ahora = Date.UTC(2026, 11, 14, 12);
    const token = emitirTokenSimulado(cuenta, 'n-1', secreto, ahora);
    expect(validarTokenSimulado(token, 'n-1', secreto, ahora)).toMatchObject({ email: cuenta.email, rol: 'analista' });
    expect(() => validarTokenSimulado('abc', 'n-1', secreto, ahora)).toThrow('formato');
    expect(() => validarTokenSimulado(null, 'n-1', secreto, ahora)).toThrow('formato');
    expect(() => validarTokenSimulado(token.slice(0, -2) + 'xx', 'n-1', secreto, ahora)).toThrow('Firma');
    expect(() => validarTokenSimulado(token + 'x', 'n-1', secreto, ahora)).toThrow('Firma');
    expect(() => validarTokenSimulado(token, 'otro', secreto, ahora)).toThrow('Nonce');
    expect(() => validarTokenSimulado(token, 'n-1', secreto, ahora + 301_000)).toThrow('vencido');
    expect(() => validarTokenSimulado(reemplazarClaims(token, { tid: 'otro-inquilino' }), 'n-1', secreto, ahora)).toThrow('inquilino');
    expect(() => validarTokenSimulado(reemplazarClaims(token, { aud: 'otra-app' }), 'n-1', secreto, ahora)).toThrow('aplicación');
    expect(() => validarTokenSimulado(reemplazarClaims(token, { roles: ['Otro.Rol'] }), 'n-1', secreto, ahora)).toThrow('rol');
    expect(() => validarTokenSimulado(reemplazarClaims(token, { roles: undefined }), 'n-1', secreto, ahora)).toThrow('rol');
    expect(() => validarTokenSimulado(emitirTokenSimulado({ ...cuenta, rol: 'jefatura' }, 'n-1', secreto, ahora), 'n-1', secreto, ahora))
      .toThrow('rol');
  });
});
