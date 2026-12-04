// Pruebas de las mejoras: lectura del CV, preguntas de IA según CV,
// envío por Gmail, aviso al correo del equipo e invitaciones de entrevista.
import { readFileSync } from 'node:fs';
import { afterAll, afterEach, beforeAll, describe, expect, it } from 'vitest';
import request from 'supertest';
import app from './app.js';
import { cerrarDb, query } from './db.js';
import { cargarDemo, prepararDb } from './db/preparar.js';
import { sugerirPreguntasConCv } from './modeloEntrevista.js';
import { configuracionIntegraciones, crearServiciosExternos, mensajeGmail } from './services/comunicaciones.js';
import { manejadoresDeIntegraciones } from './services/integraciones.js';
import { procesarIntegraciones } from './services/outbox.js';
import { extraerTextoPdf } from './services/textoPdf.js';

const cvArmando = readFileSync(new URL('../docs/demo/CV-Armando-Lacas.pdf', import.meta.url));
const cvIsabel = readFileSync(new URL('../docs/demo/CV-Isabel-Fuentes.pdf', import.meta.url));
const ofertaSupervisor = {
  cargo: 'Supervisor de producción', descripcion: 'Supervisar la línea de proceso de salmón en planta',
  funciones: 'Coordinar turnos y relevos, controlar indicadores de producción y rendimiento',
  requisitos: 'Experiencia liderando equipos en planta de proceso, normas HACCP y licencia de conducir',
};

// PDF mínimo sin comprimir, escrito a mano, para probar los operadores de texto
function pdfSimple(contenido) {
  return Buffer.from(`%PDF-1.4
1 0 obj << /Type /Catalog /Pages 2 0 R >> endobj
2 0 obj << /Type /Pages /Kids [3 0 R] /Count 1 >> endobj
3 0 obj << /Type /Page /Parent 2 0 R /Resources << /Font << /F1 4 0 R >> >> /Contents 5 0 R >> endobj
4 0 obj << /Type /Font /Subtype /Type1 /BaseFont /Helvetica >> endobj
5 0 obj << /Length ${contenido.length} >>
stream
${contenido}
endstream
endobj
%%EOF`, 'latin1');
}

describe('lectura de texto del CV en PDF', () => {
  it('lee un PDF comprimido con ASCII85 y Flate (CV de Isabel)', () => {
    const texto = extraerTextoPdf(cvIsabel);
    expect(texto).toContain('Isabel Fuentes');
    expect(texto).toContain('mantenimiento preventivo');
  });

  it('lee fuentes incrustadas con tabla ToUnicode, tildes y ñ (CV de Armando)', () => {
    const texto = extraerTextoPdf(cvArmando);
    expect(texto).toContain('Armando Lacas Muñoz');
    expect(texto).toContain('Coordiné turnos de 25 personas');
  });

  it('interpreta Tj, TJ, cadenas hexadecimales, escapes y saltos de línea', () => {
    const texto = extraerTextoPdf(pdfSimple(
      'BT /F1 12 Tf 72 700 Td (Hola \\(mundo\\)) Tj 0 -14 Td [(Sup) -300 (ervisor)] TJ T* <4F4B> Tj ET'));
    expect(texto.split('\n')).toEqual(['Hola (mundo)', 'Sup ervisor', 'OK']);
  });

  it('devuelve texto vacío si el archivo no es PDF o está dañado', () => {
    expect(extraerTextoPdf(Buffer.from('no es un pdf'))).toBe('');
    expect(extraerTextoPdf(Buffer.from('%PDF-1.4\n1 0 obj << /Filter /FlateDecode >> stream\nbasura\nendstream endobj'))).toBe('');
    expect(extraerTextoPdf(null)).toBe('');
  });
});

describe('IA: preguntas de entrevista a partir del CV', () => {
  const resultado = sugerirPreguntasConCv(ofertaSupervisor, extraerTextoPdf(cvArmando));

  it('cita líneas reales del CV relacionadas con el cargo', () => {
    const experiencia = resultado.sugerencias.filter((s) => s.tipo === 'experiencia');
    expect(experiencia.length).toBeGreaterThan(0);
    expect(experiencia[0].pregunta).toMatch(/^En tu CV indicas: «.+»/);
    expect(experiencia[0].terminos.length).toBeGreaterThan(0);
  });

  it('pregunta por los requisitos que el CV no menciona', () => {
    const brecha = resultado.sugerencias.find((s) => s.tipo === 'brecha');
    expect(brecha.pregunta).toContain('licencia');
    expect(resultado.adecuacion.faltantes).toEqual(expect.arrayContaining(['licencia', 'conducir']));
  });

  it('calcula una coincidencia orientativa mayor para el CV más afín', () => {
    const isabel = sugerirPreguntasConCv(ofertaSupervisor, extraerTextoPdf(cvIsabel));
    expect(resultado.adecuacion.porcentaje).toBeGreaterThan(isabel.adecuacion.porcentaje);
    expect(resultado.adecuacion.porcentaje).toBeLessThanOrEqual(100);
  });

  it('explica sus criterios y exige revisión humana', () => {
    expect(resultado.criterio).toMatch(/CV/);
    expect(resultado.limitacion).toMatch(/no decide/);
    expect(resultado.limitacion).toMatch(/no se envía a terceros/);
  });

  it('usa solo la oferta si el CV no tiene texto (por ejemplo, escaneado)', () => {
    const sinTexto = sugerirPreguntasConCv(ofertaSupervisor, '');
    expect(sinTexto).toMatchObject({ cvLeido: false, adecuacion: null });
    expect(sinTexto.aviso).toMatch(/escaneado/);
    expect(sinTexto.sugerencias.every((s) => s.tipo === 'oferta')).toBe(true);
  });

  it('no cita líneas con datos de contacto', () => {
    const texto = 'Correo armando@example.test supervisor de planta de proceso\nTeléfono +56 9 4567 1234 supervisor de planta de proceso';
    const r = sugerirPreguntasConCv(ofertaSupervisor, texto);
    expect(r.sugerencias.filter((s) => s.tipo === 'experiencia')).toHaveLength(0);
  });
});

describe('envío de correos con Gmail', () => {
  const envGmail = {
    GOOGLE_CLIENT_ID: 'id', GOOGLE_CLIENT_SECRET: 'secreto', GOOGLE_REFRESH_TOKEN: 'token',
    GMAIL_REMITENTE: 'equipo.aquachile@example.test',
  };

  it('arma un mensaje MIME UTF-8 sin permitir inyectar encabezados', () => {
    const raw = mensajeGmail('equipo@example.test', 'otra@example.test\r\nBcc: x@example.test', 'Asunto ñandú', 'Texto con tilde: ó');
    const mime = Buffer.from(raw, 'base64url').toString('utf8');
    expect(mime).toContain('To: otra@example.test  Bcc: x@example.test');
    expect(mime).not.toMatch(/\r\nBcc:/);
    expect(mime).toContain('Subject: =?UTF-8?B?' + Buffer.from('Asunto ñandú').toString('base64') + '?=');
    expect(Buffer.from(mime.split('\r\n\r\n')[1], 'base64').toString('utf8')).toBe('Texto con tilde: ó');
  });

  it('activa Gmail con la autorización de Google y prefiere Resend si también está configurado', () => {
    expect(configuracionIntegraciones(envGmail)).toMatchObject({ correo: true, proveedorCorreo: 'Gmail' });
    expect(configuracionIntegraciones({ ...envGmail, RESEND_API_KEY: 'k', RESEND_FROM_EMAIL: 'a@example.test' }).proveedorCorreo).toBe('Resend');
    expect(configuracionIntegraciones({ GMAIL_REMITENTE: 'a@example.test' })).toMatchObject({ correo: false, proveedorCorreo: null });
  });

  it('envía por la API de Gmail usando el token de Google', async () => {
    const llamadas = [];
    const servicios = crearServiciosExternos(envGmail, async (direccion, opciones) => {
      llamadas.push([new URL(direccion).hostname, opciones]);
      if (direccion.includes('oauth2')) return Response.json({ access_token: 'acceso', expires_in: 3600 });
      return Response.json({ id: 'mensaje-1' });
    });
    await servicios.correo('clave', { destinatario: 'postulante@example.test', asunto: 'Hola', texto: 'Prueba' });
    const [host, opciones] = llamadas.at(-1);
    expect(host).toBe('gmail.googleapis.com');
    expect(opciones.headers.Authorization).toBe('Bearer acceso');
    const mime = Buffer.from(JSON.parse(opciones.body).raw, 'base64url').toString('utf8');
    expect(mime).toContain('To: postulante@example.test');
    expect(mime).toContain('<equipo.aquachile@example.test>');
  });
});

describe('API: aviso al equipo, preguntas según CV e invitación al correo del equipo', () => {
  const analista = request.agent(app);
  const evaluador = request.agent(app);
  const publico = request(app);
  const equipo = 'equipo.reclutamiento@example.test';
  let postulacionId;

  beforeAll(async () => {
    process.env.CORREO_EQUIPO = equipo;
    await prepararDb();
    await cargarDemo();
    await analista.post('/api/auth/login').send({ email: 'paula.herrera@demo.cl', password: 'Aqua2026' });
    await evaluador.post('/api/auth/login').send({ email: 'camila.rojas@demo.cl', password: 'Aqua2026' });
    const post = await publico.post('/api/postulaciones').field('ofertaId', '1')
      .field('nombre', 'Armando Lacas').field('email', 'armando@example.test').field('telefono', '+56945671234')
      .attach('cv', cvArmando, { filename: 'CV-Armando-Lacas.pdf', contentType: 'application/pdf' });
    expect(post.status).toBe(201);
    postulacionId = post.body.id;
  });
  afterEach(() => { process.env.CORREO_EQUIPO = equipo; });
  afterAll(async () => {
    delete process.env.CORREO_EQUIPO;
    await cerrarDb();
  });

  it('encola un aviso de nuevo postulante al correo del equipo, sin adjuntar el CV', async () => {
    const { rows: [tarea] } = await query('SELECT datos FROM integracion_tareas WHERE clave = $1',
      ['correo:equipo:postulacion:' + postulacionId]);
    expect(tarea.datos.destinatario).toBe(equipo);
    expect(tarea.datos.asunto).toContain('Nuevo postulante: Armando Lacas');
    expect(tarea.datos.texto).toContain('armando@example.test');
    expect(tarea.datos.texto).toContain('/postulaciones');
  });

  it('envía el aviso al equipo por Gmail al procesar la cola', async () => {
    const enviados = [];
    const servicios = crearServiciosExternos({
      GOOGLE_CLIENT_ID: 'id', GOOGLE_CLIENT_SECRET: 's', GOOGLE_REFRESH_TOKEN: 't', GMAIL_REMITENTE: equipo,
    }, async (direccion, opciones) => {
      if (direccion.includes('oauth2')) return Response.json({ access_token: 'a', expires_in: 3600 });
      if (direccion.includes('gmail')) {
        enviados.push(Buffer.from(JSON.parse(opciones.body).raw, 'base64url').toString('utf8'));
        return Response.json({ id: 'm' });
      }
      return Response.json({ ids: ['x'], id: 'x' });
    });
    const { drive, ...soloCorreo } = manejadoresDeIntegraciones(servicios);
    await procesarIntegraciones(soloCorreo);
    expect(enviados.some((m) => m.includes('To: ' + equipo))).toBe(true);
    expect(enviados.some((m) => m.includes('To: armando@example.test'))).toBe(true);
  });

  it('sugiere preguntas leyendo el CV guardado (solo analista)', async () => {
    const ruta = '/api/gestion/postulaciones/' + postulacionId + '/preguntas';
    expect((await publico.get(ruta)).status).toBe(401);
    expect((await evaluador.get(ruta)).status).toBe(403);
    expect((await analista.get('/api/gestion/postulaciones/2147483647/preguntas')).status).toBe(404);
    const respuesta = await analista.get(ruta);
    expect(respuesta.status).toBe(200);
    expect(respuesta.body.cvLeido).toBe(true);
    expect(respuesta.body.sugerencias.some((s) => s.pregunta.startsWith('En tu CV indicas'))).toBe(true);
    expect(respuesta.body.adecuacion.porcentaje).toBeGreaterThanOrEqual(0);
  });

  it('informa el proveedor de correo en el listado de postulaciones', async () => {
    const [primera] = (await analista.get('/api/gestion/postulaciones')).body;
    expect(primera).toHaveProperty('proveedorCorreo');
  });

  it('invita al correo del equipo y al postulante al agendar la entrevista', async () => {
    const { body: { id } } = await analista.post('/api/gestion/postulaciones/' + postulacionId + '/solicitud');
    const ruta = '/api/solicitudes/' + id;
    expect((await analista.put(ruta).send({ responsableId: 3, fechaEntrevista: '2026-12-15',
      horaEntrevista: '09:30', duracionMinutos: 45 })).status).toBe(200);
    expect((await analista.patch(ruta + '/etapa').send({ etapa: 'agendada' })).status).toBe(200);
    const { rows } = await query(`SELECT datos FROM integracion_tareas
      WHERE proveedor = 'calendario' AND grupo = $1 ORDER BY id DESC LIMIT 1`, ['calendario:' + id]);
    expect(rows[0].datos.evento.attendees).toEqual([{ email: equipo }, { email: 'armando@example.test' }]);
  });
});
