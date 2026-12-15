import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import request from 'supertest';
import app from './app.js';
import { cerrarDb, query } from './db.js';
import { cargarDemo, prepararDb } from './db/preparar.js';
import { sugerirPreguntas } from './modeloEntrevista.js';

const analista = request.agent(app);
const evaluador = request.agent(app);
const otro = request.agent(app);
const anonimo = request(app);
const clave = 'Aqua2026';
const login = (cliente, email) => cliente.post('/api/auth/login').send({ email, password: clave });
const oferta = {
  cargo: 'Técnico de refrigeración', familiaCargo: 'Técnico A', ubicacion: 'Planta Calbuco',
  modalidad: 'Presencial', cupos: 2, descripcion: 'Mantenimiento preventivo de equipos',
  funciones: 'Inspeccionar máquinas y resolver fallas', requisitos: 'Seguridad industrial y mantenimiento eléctrico',
  beneficios: 'Alimentación y transporte', sueldo: '$900.000 a $1.100.000 CLP',
};
const pdf = Buffer.from('%PDF-1.4\n% CV ficticio\n%%EOF\n');
const persona = { nombre: 'Isabel Fuentes', email: 'isabel@example.test', telefono: '+56911112222' };
const candidato = { ...persona, ...Object.fromEntries(['cargo', 'familiaCargo', 'ubicacion'].map((campo) => [campo, oferta[campo]])), origen: 'Externo' };
const postulacion = (id, archivo = pdf, nombre = 'cv-isabel.pdf') => anonimo.post('/api/postulaciones')
  .field('ofertaId', id).field('nombre', persona.nombre).field('email', persona.email).field('telefono', persona.telefono)
  .attach('cv', archivo, { filename: nombre, contentType: 'application/pdf' });

beforeAll(async () => {
  await prepararDb();
  await cargarDemo();
  await cargarDemo();
  expect((await login(analista, 'paula.herrera@demo.cl')).status).toBe(200);
  expect((await login(evaluador, 'camila.rojas@demo.cl')).status).toBe(200);
  expect((await login(otro, 'diego.munoz@demo.cl')).status).toBe(200);
});

afterAll(cerrarDb);

describe('sesión y documentación', () => {
  it('valida entradas, comprueba credenciales y mantiene un JWT en cookie HttpOnly', async () => {
    expect((await anonimo.post('/api/auth/login').send({ email: 12 })).status).toBe(400);
    expect((await anonimo.post('/api/auth/login').send({ email: 'paula.herrera@demo.cl', password: 'mala' })).status).toBe(401);
    expect((await login(anonimo, 'ausente@example.test')).status).toBe(401);
    const auth = await login(anonimo, 'paula.herrera@demo.cl');
    expect(auth.headers['set-cookie'][0]).toMatch(/aquachile_sesion=.*HttpOnly.*SameSite=Strict/);
    expect(auth.body).toEqual({ usuario: expect.objectContaining({ rol: 'analista' }) });
    expect(auth.body.usuario).not.toHaveProperty('password_hash');
    const cookie = auth.headers['set-cookie'][0].split(';')[0];
    const perfil = await anonimo.get('/api/auth/perfil').set('Cookie', cookie);
    expect(perfil.body).toEqual(auth.body.usuario);
    expect((await anonimo.post('/api/auth/logout').set('Cookie', cookie)).status).toBe(204);
    expect((await anonimo.get('/api/auth/perfil').set('Cookie', cookie)).status).toBe(401);
    expect((await anonimo.post('/api/auth/logout')).status).toBe(204);
    expect((await anonimo.get('/api/candidatos').set('Cookie', 'aquachile_sesion=abc')).status).toBe(401);
    expect((await anonimo.get('/api/ofertas')).status).toBe(401);
  });

  it('restringe funciones de analista y peticiones de escritura de un origen ajeno', async () => {
    expect((await evaluador.get('/api/ofertas')).status).toBe(403);
    expect((await evaluador.get('/api/gestion/postulaciones')).status).toBe(403);
    expect((await analista.post('/api/ofertas').set('Origin', 'https://otro.example').send(oferta)).status).toBe(403);
    expect((await anonimo.post('/api/auth/logout').set('Sec-Fetch-Site', 'cross-site')).status).toBe(403);
  });

  it('sirve Swagger, la comprobación de base y los errores de HTTP', async () => {
    expect((await anonimo.get('/api/salud')).body).toEqual({ ok: true });
    expect((await anonimo.get('/api/docs')).text).toContain('SwaggerUIBundle');
    expect((await anonimo.get('/api/docs/')).text).toContain('SwaggerUIBundle');
    expect((await anonimo.get('/api/docs/assets/swagger-ui.css')).status).toBe(200);
    const spec = await anonimo.get('/api/openapi.json');
    expect(spec.body.openapi).toBe('3.0.3');
    expect(spec.body.paths['/postulaciones'].post.requestBody.content['multipart/form-data']).toBeDefined();
    expect((await anonimo.get('/api/ruta-ausente')).status).toBe(404);
    expect((await anonimo.post('/api/auth/login').type('json').send('{')).status).toBe(400);
    expect((await anonimo.post('/api/auth/login').send({ dato: 'x'.repeat(100000) })).status).toBe(413);
  });
});

describe('ofertas, postulaciones, CV y evaluación', () => {
  it('crea, valida, edita, publica, filtra, despublica y conserva las relaciones', async () => {
    expect((await analista.post('/api/ofertas').send({ cupos: 0 })).status).toBe(400);
    const creacion = await analista.post('/api/ofertas').send(oferta);
    expect(creacion.status).toBe(201);
    const id = creacion.body.id;
    expect(creacion.body).toMatchObject({ publicada: false, fechaPublicacion: null });
    expect((await anonimo.get(`/api/publico/ofertas/${id}`)).status).toBe(404);
    expect((await analista.get(`/api/ofertas/${id}`)).body).toMatchObject(oferta);
    expect(creacion.body).toMatchObject({ cerradaEn: null, motivoCierre: null });
    expect((await analista.get('/api/ofertas')).body).toContainEqual({ ...creacion.body, postulaciones: 0 });
    expect((await analista.get('/api/ofertas/mal-id')).status).toBe(404);
    expect((await analista.get('/api/ofertas/999999')).status).toBe(404);
    expect((await postulacion(id)).status).toBe(404);
    expect((await analista.put('/api/ofertas/999999').send(oferta)).status).toBe(404);
    expect((await analista.put(`/api/ofertas/${id}`).send({ ...oferta, cupos: 3 })).body.cupos).toBe(3);
    expect((await analista.patch(`/api/ofertas/${id}/publicacion`).send({ publicada: 'sí' })).status).toBe(400);
    expect((await analista.patch('/api/ofertas/999999/publicacion').send({ publicada: true })).status).toBe(404);
    const publi = await analista.patch(`/api/ofertas/${id}/publicacion`).send({ publicada: true });
    expect(publi.body.fechaPublicacion).toMatch(/^\d{4}-\d{2}-\d{2}$/);
    expect((await anonimo.get(`/api/publico/ofertas/${id}`)).body).toEqual(publi.body);
    const resultados = await anonimo.get('/api/publico/ofertas').query({ q: 'refrigeracion', categoria: 'Técnico A' });
    expect(resultados.body.map((oferta) => oferta.id)).toEqual([id]);
    expect((await anonimo.get('/api/publico/ofertas').query({ q: ['uno', 'dos'] })).status).toBe(400);
    expect((await analista.delete(`/api/ofertas/${id}`)).status).toBe(409);

    expect((await anonimo.post('/api/postulaciones').send({ ofertaId: id })).body.errores.cv).toBeDefined();
    expect((await postulacion(id, pdf, 'cv.txt')).status).toBe(400);
    expect((await postulacion(id, Buffer.from('no es PDF'))).status).toBe(400);
    expect((await postulacion(id, Buffer.alloc(4 * 1024 * 1024 + 2))).status).toBe(413);

    const solicitudCv = await postulacion(id);
    expect(solicitudCv.status).toBe(201);
    const postId = solicitudCv.body.id;
    expect((await postulacion(id)).status).toBe(409);
    expect((await query('SELECT id FROM candidatos WHERE email = $1', [persona.email])).rows).toHaveLength(1);
    const [post] = (await analista.get('/api/gestion/postulaciones')).body;
    expect(post).toMatchObject({ id: postId, ofertaId: id, nombre: persona.nombre, nombreCv: 'cv-isabel.pdf' });
    expect(post.carpeta).toMatch(/^isabel-fuentes-[0-9a-f-]{36}$/);
    const rutaCv = `/api/gestion/postulaciones/${postId}/cv`;
    expect((await anonimo.get(rutaCv)).status).toBe(401);
    expect((await evaluador.get(rutaCv)).status).toBe(403);
    expect((await analista.get('/api/gestion/postulaciones/999999/cv')).status).toBe(404);
    expect((await analista.get('/api/gestion/postulaciones/invalido/cv')).status).toBe(404);
    const cv = await analista.get(rutaCv).buffer().parse((res, cb) => {
      const chunks = [];
      res.on('data', (chunk) => chunks.push(chunk));
      res.on('end', () => cb(null, Buffer.concat(chunks)));
    });
    expect(cv.headers['content-disposition']).toContain('attachment');
    expect(cv.body).toEqual(pdf);

    const rutaSolicitud = `/api/gestion/postulaciones/${postId}/solicitud`;
    const intentos = await Promise.all([analista.post(rutaSolicitud), analista.post(rutaSolicitud)]);
    expect(intentos.map((r) => r.status).sort()).toEqual([200, 201]);
    expect(intentos[0].body.id).toBe(intentos[1].body.id);
    expect((await analista.post('/api/gestion/postulaciones/999999/solicitud')).status).toBe(404);
    const ruta = `/api/solicitudes/${intentos[0].body.id}`;
    expect((await analista.get(ruta)).body).toMatchObject({ candidatoId: post.candidatoId, etapa: 'recibida', evaluacion: null });
    expect((await analista.patch(ruta + '/etapa').send({ etapa: 'agendada' })).status).toBe(400);
    expect((await analista.patch(ruta + '/etapa').send({ etapa: 'agendada', comentario: 1 })).status).toBe(400);
    expect((await analista.put(ruta).send({ fechaEntrevista: '2026-02-31' })).status).toBe(400);
    expect((await analista.put(ruta).send({ responsableId: 1 })).status).toBe(400);
    expect((await evaluador.put(ruta).send({ responsableId: 3 })).status).toBe(403);
    const responsables = (await analista.get('/api/usuarios/evaluadores')).body;
    const camila = responsables.find((usuario) => usuario.nombre === 'Camila Rojas');
    expect((await analista.put(ruta).send({ responsableId: camila.id, fechaEntrevista: '2026-11-28',
      observaciones: 'Caso ficticio.' })).body.responsableId).toBe(camila.id);
    expect((await analista.patch(ruta + '/etapa').send({ etapa: 'agendada' })).status).toBe(200);
    expect((await otro.patch(ruta + '/etapa').send({ etapa: 'realizada' })).status).toBe(403);
    expect((await analista.put(ruta).send({ responsableId: null })).status).toBe(400);
    const datos = { fechaEvaluacion: '2026-11-28', resultado: 'Recomendado', observaciones: 'Fundamenta sus prácticas con casos demostrables.' };
    expect((await evaluador.put(ruta + '/evaluacion').send(datos)).status).toBe(400);
    expect((await evaluador.patch(ruta + '/etapa').send({ etapa: 'realizada' })).status).toBe(200);
    expect((await analista.put(ruta + '/evaluacion').send(datos)).status).toBe(403);
    expect((await otro.put(ruta + '/evaluacion').send(datos)).status).toBe(403);
    expect((await evaluador.put(ruta + '/evaluacion').send({})).status).toBe(400);
    expect((await evaluador.put(ruta + '/evaluacion').send(datos)).body.estado).toBe('En proceso');
    const cierre = await evaluador.patch(ruta + '/etapa').send({ etapa: 'enviado', comentario: 'Informe enviado en demo.' });
    expect(cierre.status).toBe(200);
    expect(cierre.body.evaluacion.estado).toBe('Finalizada');
    expect(cierre.body.solicitud.historial).toHaveLength(4);
    expect((await analista.get('/api/solicitudes/evaluaciones')).body).toContainEqual(cierre.body.evaluacion);
    expect((await evaluador.patch(ruta + '/etapa').send({ etapa: 'realizada' })).body.evaluacion.estado).toBe('En proceso');

    expect((await analista.get(`/api/ofertas/${id}/preguntas`)).body.sugerencias[0].terminos).not.toHaveLength(0);
    expect((await analista.get('/api/ofertas/999999/preguntas')).status).toBe(404);
    expect((await analista.get('/api/ofertas')).body.find((o) => o.id === id).postulaciones).toBe(1);
    // Cierre por falta de cupos: sale del portal, no recibe postulaciones y no se puede publicar sin reabrirla
    const rutaCierre = `/api/ofertas/${id}/cierre`;
    expect((await analista.patch(rutaCierre).send({ motivo: 'otro' })).status).toBe(400);
    expect((await analista.patch(rutaCierre).send({})).status).toBe(400);
    expect((await evaluador.patch(rutaCierre).send({ motivo: 'sin_cupos' })).status).toBe(403);
    expect((await analista.patch('/api/ofertas/999999/cierre').send({ motivo: 'sin_cupos' })).status).toBe(404);
    const cerrada = await analista.patch(rutaCierre).send({ motivo: 'sin_cupos' });
    expect(cerrada.body).toMatchObject({ publicada: false, motivoCierre: 'sin_cupos', cerradaEn: expect.any(String) });
    expect((await anonimo.get(`/api/publico/ofertas/${id}`)).status).toBe(404);
    expect((await postulacion(id, pdf)).status).toBe(404);
    const otraVez = await analista.patch(rutaCierre).send({ motivo: 'administrativa' });
    expect(otraVez.body).toMatchObject({ motivoCierre: 'administrativa', cerradaEn: cerrada.body.cerradaEn });
    const intentoPublicar = await analista.patch(`/api/ofertas/${id}/publicacion`).send({ publicada: true });
    expect(intentoPublicar.status).toBe(409);
    expect(intentoPublicar.body.error).toMatch(/Reábrela/);
    expect((await analista.patch(rutaCierre).send({ motivo: null })).body).toMatchObject({ motivoCierre: null, cerradaEn: null, publicada: false });
    expect((await analista.patch(`/api/ofertas/${id}/publicacion`).send({ publicada: true })).body.publicada).toBe(true);
    expect((await analista.patch(`/api/ofertas/${id}/publicacion`).send({ publicada: false })).body.publicada).toBe(false);
    expect((await anonimo.get(`/api/publico/ofertas/${id}`)).status).toBe(404);
    expect((await analista.delete(`/api/ofertas/${id}`)).status).toBe(409);
    const borrador = await analista.post('/api/ofertas').send(oferta);
    expect((await analista.delete(`/api/ofertas/${borrador.body.id}`)).status).toBe(204);
    expect((await analista.delete(`/api/ofertas/${borrador.body.id}`)).status).toBe(404);
  });

  it('registra y actualiza candidatos y permite solicitudes internas', async () => {
    expect((await analista.post('/api/candidatos').send({ email: 'mal' })).status).toBe(400);
    const nuevo = await analista.post('/api/candidatos').send(candidato);
    expect(nuevo.status).toBe(201);
    const id = nuevo.body.id;
    expect((await analista.get('/api/candidatos')).body).toContainEqual(nuevo.body);
    expect((await analista.get(`/api/candidatos/${id}`)).body).toEqual(nuevo.body);
    expect((await analista.get('/api/candidatos/malo')).status).toBe(404);
    expect((await analista.get('/api/candidatos/2147483647')).status).toBe(404);
    expect((await analista.put(`/api/candidatos/${id}`).send({ ...candidato, cargo: 'Técnico mecánico' })).body.cargo).toBe('Técnico mecánico');
    expect((await analista.put('/api/candidatos/2147483647').send(candidato)).status).toBe(404);
    expect((await analista.put(`/api/candidatos/${id}`).send({})).status).toBe(400);
    expect((await analista.post('/api/solicitudes').send({})).status).toBe(400);
    const datos = { candidatoId: id, cargo: 'Técnico mecánico', familiaCargo: 'Técnico A', analista: 'Paula Herrera' };
    expect((await analista.post('/api/solicitudes').send({ ...datos, candidatoId: 2147483647 })).status).toBe(400);
    const solicitud = await analista.post('/api/solicitudes').send(datos);
    expect(solicitud.status).toBe(201);
    expect((await analista.get('/api/solicitudes')).body).toContainEqual(solicitud.body);
    expect((await analista.get('/api/solicitudes/2147483647')).status).toBe(404);
    expect((await analista.get('/api/solicitudes/malo')).status).toBe(404);
  });
});

it('recomienda distintos temas según la oferta y ofrece una pregunta base si no hay coincidencias', () => {
  const tecnico = sugerirPreguntas(oferta);
  const analitico = sugerirPreguntas({ cargo: 'Analista de datos', requisitos: 'métricas indicadores presupuesto' });
  expect(tecnico[0].tema).toBe('Mantenimiento técnico');
  expect(analitico[0].tema).toBe('Análisis de información');
  expect(sugerirPreguntas({ cargo: 'XYZ' })[0]).toMatchObject({ similitud: 0, terminos: [] });
});
