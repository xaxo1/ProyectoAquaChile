// Pruebas de las cuentas reales: creación de cuentas por el analista y cambio de contraseña.
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import request from 'supertest';
import app from './app.js';
import { cerrarDb } from './db.js';
import { cargarDemo, prepararDb } from './db/preparar.js';
import { errorPassword, validarCambioPassword, validarUsuario } from '../src/utils/validaciones.js';

const nueva = { nombre: 'Josefa Pérez', email: 'Josefa.Perez@AquaChile.test', rol: 'evaluador', password: 'Inicial2026' };

describe('Reglas de contraseña y cuenta', () => {
  it('exige 8 a 72 caracteres con letras y números', () => {
    expect(errorPassword('')).toBe('Ingresa una contraseña.');
    expect(errorPassword('abc12')).toBe('Usa al menos 8 caracteres.');
    expect(errorPassword('solamenteletras')).toBe('Combina letras y números.');
    expect(errorPassword('a1'.repeat(37))).toBe('Usa una contraseña de hasta 72 caracteres.');
    expect(errorPassword('Ñandú2026')).toBe('');
  });

  it('valida nombre, correo y rol de una cuenta nueva', () => {
    expect(validarUsuario(nueva)).toEqual({});
    expect(validarUsuario({ nombre: 'J1', email: 'malo', rol: 'admin', password: 'x' })).toEqual({
      nombre: 'Ingresa el nombre completo.', email: 'El correo no tiene un formato válido.',
      rol: 'Selecciona un rol.', password: 'Usa al menos 8 caracteres.',
    });
  });

  it('pide una contraseña nueva distinta de la actual', () => {
    expect(validarCambioPassword({ actual: 'Clave2026', nueva: 'Clave2026' }).nueva).toMatch(/distinta/);
    expect(validarCambioPassword({ nueva: 'Otra2026x' })).toEqual({ actual: 'Ingresa tu contraseña actual.' });
  });
});

describe('API de cuentas del equipo', () => {
  const analista = request.agent(app);
  const evaluador = request.agent(app);

  beforeAll(async () => {
    await prepararDb();
    await cargarDemo();
    await analista.post('/api/auth/login').send({ email: 'paula.herrera@demo.cl', password: 'Aqua2026' });
    await evaluador.post('/api/auth/login').send({ email: 'camila.rojas@demo.cl', password: 'Aqua2026' });
  });
  afterAll(cerrarDb);

  it('solo un analista con sesión lista y crea cuentas', async () => {
    expect((await request(app).get('/api/usuarios')).status).toBe(401);
    expect((await evaluador.get('/api/usuarios')).status).toBe(403);
    expect((await evaluador.post('/api/usuarios').send(nueva)).status).toBe(403);
    const lista = await analista.get('/api/usuarios');
    expect(lista.status).toBe(200);
    expect(lista.body[0]).toEqual({ id: expect.any(Number), nombre: expect.any(String), email: expect.any(String), rol: 'analista' });
    expect(lista.body.some((u) => 'password_hash' in u)).toBe(false);
  });

  it('crea la cuenta con correo normalizado y la nueva persona puede iniciar sesión', async () => {
    const creada = await analista.post('/api/usuarios').send(nueva);
    expect(creada.status).toBe(201);
    expect(creada.body).toEqual({ id: expect.any(Number), nombre: 'Josefa Pérez', email: 'josefa.perez@aquachile.test', rol: 'evaluador' });
    const login = await request(app).post('/api/auth/login').send({ email: 'josefa.perez@aquachile.test', password: 'Inicial2026' });
    expect(login.status).toBe(200);
    expect(login.body.usuario.rol).toBe('evaluador');
  });

  it('rechaza datos inválidos (400) y correos repetidos (409)', async () => {
    const invalida = await analista.post('/api/usuarios').send({ ...nueva, password: 'corta' });
    expect(invalida.status).toBe(400);
    expect(invalida.body.errores).toEqual({ password: 'Usa al menos 8 caracteres.' });
    const repetida = await analista.post('/api/usuarios').send({ ...nueva, email: 'PAULA.HERRERA@demo.cl' });
    expect(repetida.status).toBe(409);
    expect(repetida.body.errores.email).toMatch(/Ya existe/);
  });

  it('cambia la contraseña propia, cierra las otras sesiones y mantiene la actual', async () => {
    const otraSesion = request.agent(app);
    await otraSesion.post('/api/auth/login').send({ email: 'camila.rojas@demo.cl', password: 'Aqua2026' });
    expect((await otraSesion.get('/api/auth/perfil')).status).toBe(200);

    const sinSesion = await request(app).put('/api/auth/password').send({ actual: 'Aqua2026', nueva: 'Segura2026x' });
    expect(sinSesion.status).toBe(401);
    const incorrecta = await evaluador.put('/api/auth/password').send({ actual: 'NoEsLaClave1', nueva: 'Segura2026x' });
    expect(incorrecta.status).toBe(400);
    expect(incorrecta.body.errores).toEqual({ actual: 'La contraseña actual no es correcta.' });
    expect((await evaluador.put('/api/auth/password').send({ actual: 'Aqua2026', nueva: 'debil' })).status).toBe(400);

    expect((await evaluador.put('/api/auth/password').send({ actual: 'Aqua2026', nueva: 'Segura2026x' })).status).toBe(204);
    expect((await evaluador.get('/api/auth/perfil')).status).toBe(200);
    expect((await otraSesion.get('/api/auth/perfil')).status).toBe(401);
    expect((await request(app).post('/api/auth/login').send({ email: 'camila.rojas@demo.cl', password: 'Aqua2026' })).status).toBe(401);
    expect((await request(app).post('/api/auth/login').send({ email: 'camila.rojas@demo.cl', password: 'Segura2026x' })).status).toBe(200);
  });
});
