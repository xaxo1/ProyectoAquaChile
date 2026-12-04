// Pruebas unitarias del backend: cada caso revisa una regla por separado.
// Complementan los escenarios integrados de api.test.js.
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import jwt from 'jsonwebtoken';
import request from 'supertest';
import app from './app.js';
import { cerrarDb } from './db.js';
import { cargarDemo, prepararDb } from './db/preparar.js';
import { ErrorHttp } from './http.js';
import { DESCRIPCION_MODELO, sugerirPreguntas } from './modeloEntrevista.js';
import { NOMBRE_COOKIE, leerToken, soloRol, verificarOrigen } from './middleware/auth.js';
import { MAX_CV_BYTES, validarCv, validarOferta, validarPostulante } from '../src/utils/reclutamiento.js';
import { validarCambioEtapa } from '../src/utils/validaciones.js';

// Respuesta simulada de Express para probar middlewares sin servidor
function respuesta() {
  const res = { statusCode: 200, cuerpo: null };
  res.status = vi.fn((codigo) => { res.statusCode = codigo; return res; });
  res.json = vi.fn((cuerpo) => { res.cuerpo = cuerpo; return res; });
  return res;
}

const ofertaValida = {
  cargo: 'Operario de planta', familiaCargo: 'Operario Calificado', ubicacion: 'Planta Calbuco',
  modalidad: 'Presencial', cupos: 3, sueldo: '$700.000 CLP', descripcion: 'Proceso productivo',
  funciones: 'Operar la línea', requisitos: 'Enseñanza media', beneficios: 'Transporte',
};

describe('autorización por rol (soloRol)', () => {
  it('deja pasar al rol permitido', () => {
    const next = vi.fn();
    soloRol('analista')({ usuario: { rol: 'analista' } }, respuesta(), next);
    expect(next).toHaveBeenCalledOnce();
  });

  it('responde 403 a un rol no permitido', () => {
    const next = vi.fn();
    const res = respuesta();
    soloRol('analista')({ usuario: { rol: 'evaluador' } }, res, next);
    expect(next).not.toHaveBeenCalled();
    expect(res.statusCode).toBe(403);
    expect(res.cuerpo.error).toMatch(/permiso/);
  });

  it('responde 403 si no hay usuario en la petición', () => {
    const res = respuesta();
    soloRol('evaluador')({}, res, vi.fn());
    expect(res.statusCode).toBe(403);
  });
});

describe('lectura del JWT (leerToken)', () => {
  const peticion = (cookie) => ({ headers: { cookie } });

  it('devuelve null sin cookie de sesión', () => {
    expect(leerToken(peticion(undefined))).toBeNull();
    expect(leerToken(peticion('otra=1'))).toBeNull();
  });

  it('rechaza un token mal formado', () => {
    expect(leerToken(peticion(`${NOMBRE_COOKIE}=no-es-un-jwt`))).toBeNull();
  });

  it('rechaza un token firmado con otra clave', () => {
    const falso = jwt.sign({}, 'clave-de-un-atacante', { subject: '1', issuer: 'aquachile', audience: 'aquachile' });
    expect(leerToken(peticion(`${NOMBRE_COOKIE}=${falso}`))).toBeNull();
  });
});

describe('protección de origen (verificarOrigen)', () => {
  const peticion = (method, cabeceras = {}) => ({
    method, protocol: 'http',
    get: (nombre) => ({ host: 'localhost:3001', ...cabeceras })[nombre.toLowerCase()],
  });

  it('permite lecturas desde cualquier origen', () => {
    const next = vi.fn();
    verificarOrigen(peticion('GET', { origin: 'https://otro.example' }), respuesta(), next);
    expect(next).toHaveBeenCalledOnce();
  });

  it('permite escrituras del mismo origen', () => {
    const next = vi.fn();
    verificarOrigen(peticion('POST', { origin: 'http://localhost:3001' }), respuesta(), next);
    expect(next).toHaveBeenCalledOnce();
  });

  it('bloquea escrituras de un origen ajeno', () => {
    const res = respuesta();
    verificarOrigen(peticion('POST', { origin: 'https://otro.example' }), res, vi.fn());
    expect(res.statusCode).toBe(403);
  });
});

describe('ErrorHttp', () => {
  it('conserva el código, el mensaje y los errores por campo', () => {
    const error = new ErrorHttp(404, 'No existe', { id: 'inválido' });
    expect(error).toBeInstanceOf(Error);
    expect(error).toMatchObject({ status: 404, message: 'No existe', errores: { id: 'inválido' } });
  });
});

describe('validación de ofertas', () => {
  it('acepta una oferta con todos los campos obligatorios', () => {
    expect(validarOferta(ofertaValida)).toEqual({});
  });

  it('exige modalidad presencial, híbrida o remota', () => {
    expect(validarOferta({ ...ofertaValida, modalidad: 'Teletrabajo' })).toHaveProperty('modalidad');
  });

  it('exige entre 1 y 999 cupos', () => {
    expect(validarOferta({ ...ofertaValida, cupos: 0 })).toHaveProperty('cupos');
    expect(validarOferta({ ...ofertaValida, cupos: 1000 })).toHaveProperty('cupos');
    expect(validarOferta({ ...ofertaValida, cupos: 'dos' })).toHaveProperty('cupos');
  });

  it('marca cada campo de texto vacío o demasiado largo', () => {
    const errores = validarOferta({ ...ofertaValida, cargo: '  ', beneficios: undefined, sueldo: 'x'.repeat(121) });
    expect(Object.keys(errores).sort()).toEqual(['beneficios', 'cargo', 'sueldo']);
  });
});

describe('validación del postulante y del CV', () => {
  it('pide nombre, correo y teléfono válidos', () => {
    expect(validarPostulante({ nombre: 'Isabel Fuentes', email: 'isabel@correo.cl', telefono: '+56911112222' })).toEqual({});
    const errores = validarPostulante({ nombre: 'I', email: 'sin-arroba', telefono: '123' });
    expect(Object.keys(errores).sort()).toEqual(['email', 'nombre', 'telefono']);
  });

  it('exige adjuntar el CV', () => {
    expect(validarCv(undefined)).toMatch(/Adjunta/);
  });

  it('acepta un PDF dentro del límite de tamaño', () => {
    expect(validarCv({ size: 2048, originalname: 'cv.pdf', mimetype: 'application/pdf' })).toBe('');
  });

  it('rechaza archivos vacíos o mayores a 4 MB', () => {
    expect(validarCv({ size: 0, originalname: 'cv.pdf' })).toMatch(/4 MB/);
    expect(validarCv({ size: MAX_CV_BYTES + 1, originalname: 'cv.pdf' })).toMatch(/4 MB/);
  });

  it('rechaza extensiones o tipos distintos de PDF', () => {
    expect(validarCv({ size: 10, originalname: 'cv.docx', mimetype: 'application/pdf' })).toMatch(/PDF/);
    expect(validarCv({ size: 10, originalname: 'cv.pdf', mimetype: 'image/png' })).toMatch(/PDF/);
  });
});

describe('reglas de cambio de etapa', () => {
  const base = { etapa: 'recibida', responsableId: 3, fechaEntrevista: '2026-12-10' };

  it('permite avanzar una etapa con evaluador y fecha', () => {
    expect(validarCambioEtapa(base, 'agendada', null)).toBeNull();
  });

  it('impide saltarse etapas', () => {
    expect(validarCambioEtapa(base, 'realizada', null)).toMatch(/una etapa a la vez/);
  });

  it('impide agendar sin evaluador o sin fecha', () => {
    expect(validarCambioEtapa({ ...base, responsableId: null }, 'agendada', null)).toMatch(/evaluador/);
    expect(validarCambioEtapa({ ...base, fechaEntrevista: null }, 'agendada', null)).toMatch(/fecha/);
  });

  it('impide enviar el informe sin evaluación registrada', () => {
    const realizada = { ...base, etapa: 'realizada' };
    expect(validarCambioEtapa(realizada, 'enviado', null)).toMatch(/evaluación/);
    expect(validarCambioEtapa(realizada, 'enviado', { id: 1 })).toBeNull();
  });

  it('permite retroceder y rechaza etapas inexistentes o repetidas', () => {
    expect(validarCambioEtapa({ ...base, etapa: 'agendada' }, 'recibida', null)).toBeNull();
    expect(validarCambioEtapa(base, 'archivada', null)).toMatch(/no existe/);
    expect(validarCambioEtapa(base, 'recibida', null)).toMatch(/ya está/);
  });
});

describe('modelo de IA de preguntas de entrevista', () => {
  it('declara su criterio y su limitación para la revisión humana', () => {
    expect(DESCRIPCION_MODELO.criterio).toBeTruthy();
    expect(DESCRIPCION_MODELO.limitacion).toMatch(/revisar/);
  });

  it('elige el tema de mantenimiento para un cargo técnico', () => {
    const [primera] = sugerirPreguntas({ cargo: 'Técnico mantención', funciones: 'mantenimiento preventivo de equipos y reparación de fallas' });
    expect(primera.tema).toBe('Mantenimiento técnico');
    expect(primera.terminos.length).toBeGreaterThan(0);
  });

  it('devuelve como máximo tres sugerencias ordenadas por similitud', () => {
    const sugerencias = sugerirPreguntas({
      cargo: 'Supervisor de planta', descripcion: 'liderazgo de equipo y seguridad industrial',
      funciones: 'coordinar turnos, controlar producción y prevenir riesgos', requisitos: 'análisis de indicadores',
    });
    expect(sugerencias.length).toBeLessThanOrEqual(3);
    const similitudes = sugerencias.map((s) => s.similitud);
    expect(similitudes).toEqual([...similitudes].sort((a, b) => b - a));
  });

  it('ofrece una pregunta general si no reconoce el vocabulario', () => {
    expect(sugerirPreguntas({ cargo: 'Xyzw' })).toEqual([expect.objectContaining({ tema: 'Experiencia en el cargo', similitud: 0 })]);
  });
});

describe('endpoints públicos y protegidos (API real con PostgreSQL en memoria)', () => {
  const anonimo = request(app);
  const pdf = Buffer.from('%PDF-1.4\n% CV ficticio\n%%EOF\n');
  const postular = (archivo, nombre, tipo = 'application/pdf') => anonimo.post('/api/postulaciones')
    .field('ofertaId', '1').field('nombre', 'Isabel Fuentes').field('email', 'isabel@example.test')
    .field('telefono', '+56911112222').attach('cv', archivo, { filename: nombre, contentType: tipo });

  beforeAll(async () => {
    await prepararDb();
    await cargarDemo();
  });
  afterAll(cerrarDb);

  it('el portal público lista ofertas sin iniciar sesión', async () => {
    const respuestaPortal = await anonimo.get('/api/publico/ofertas');
    expect(respuestaPortal.status).toBe(200);
    expect(Array.isArray(respuestaPortal.body)).toBe(true);
  });

  it('la gestión interna exige sesión (401)', async () => {
    for (const ruta of ['/api/ofertas', '/api/gestion/postulaciones', '/api/solicitudes', '/api/candidatos']) {
      expect((await anonimo.get(ruta)).status).toBe(401);
    }
  });

  it('el login rechaza credenciales incorrectas sin revelar cuál falló', async () => {
    const malo = await anonimo.post('/api/auth/login').send({ email: 'paula.herrera@demo.cl', password: 'incorrecta' });
    const ausente = await anonimo.post('/api/auth/login').send({ email: 'nadie@demo.cl', password: 'Aqua2026' });
    expect(malo.status).toBe(401);
    expect(ausente.status).toBe(401);
    expect(malo.body.error).toBe(ausente.body.error);
  });

  it('la postulación rechaza un archivo que no es PDF (400)', async () => {
    const res = await postular(Buffer.from('no soy un pdf'), 'cv.pdf');
    expect(res.status).toBe(400);
    expect(res.body.errores).toHaveProperty('cv');
  });

  it('la postulación rechaza una extensión distinta de .pdf (400)', async () => {
    const res = await postular(pdf, 'cv.exe', 'application/octet-stream');
    expect(res.status).toBe(400);
    expect(res.body.errores.cv).toMatch(/PDF/);
  });

  it('la postulación exige los datos del postulante (400)', async () => {
    const res = await anonimo.post('/api/postulaciones').field('ofertaId', '1')
      .attach('cv', pdf, { filename: 'cv.pdf', contentType: 'application/pdf' });
    expect(res.status).toBe(400);
    expect(Object.keys(res.body.errores)).toEqual(expect.arrayContaining(['nombre', 'email', 'telefono']));
  });

  it('la descarga de CV exige sesión de analista', async () => {
    expect((await anonimo.get('/api/gestion/postulaciones/1/cv')).status).toBe(401);
  });
});
