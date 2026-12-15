import { afterAll, beforeAll, expect, it } from 'vitest';
import request from 'supertest';
import app from './app.js';
import { cerrarDb, query } from './db.js';
import { cargarDemo, prepararDb } from './db/preparar.js';
import { crearServiciosExternos } from './services/comunicaciones.js';
import { enlaceMeet } from './services/agenda.js';
import { manejadoresDeIntegraciones } from './services/integraciones.js';
import { iniciarProcesador, procesarIntegraciones } from './services/outbox.js';
import { crearPoolSupabase } from './services/supabase.js';

const analista = request.agent(app);
const evaluador = request.agent(app);
const publico = request(app);
const pdf = Buffer.from('%PDF-1.4\nDocumento ficticio de prueba\n%%EOF\n');
const email = 'amalia@example.test';
const usuarioAnalista = 'paula.herrera@demo.cl';
const usuarioEvaluador = 'camila.rojas@demo.cl';
const envPrueba = {
  RESEND_API_KEY: 'prueba', RESEND_FROM_EMAIL: 'remitente@example.test', GOOGLE_CLIENT_ID: 'prueba',
  GOOGLE_CLIENT_SECRET: 'prueba', GOOGLE_REFRESH_TOKEN: 'prueba', GOOGLE_CALENDAR_ID: 'primary',
};
const respuesta = (datos, status = 200) => status === 204
  ? new Response(null, { status }) : Response.json(datos, { status });

function proveedoresFicticios() {
  const correos = [], eventos = new Map(), operacionesCalendar = [], archivos = new Map(), subidas = [];
  let tokenSolicitado = 0, idsGenerados = 0, falloTransitorio = false;
  const pedir = async (direccion, opciones) => {
    const url = new URL(direccion);
    if (url.hostname === 'oauth2.googleapis.com') {
      tokenSolicitado++;
      return respuesta({ access_token: 'solo-prueba', expires_in: 3600 });
    }
    if (url.hostname === 'api.resend.com') {
      const correo = JSON.parse(opciones.body);
      correos.push({ ...correo, clave: opciones.headers['Idempotency-Key'] });
      if (correo.subject.includes('Recibimos') && !falloTransitorio) {
        falloTransitorio = true;
        return respuesta({}, 429);
      }
      return respuesta({ id: 'correo-' + correos.length });
    }
    expect(opciones.headers.Authorization).toBe('Bearer solo-prueba');
    if (url.pathname.endsWith('/generateIds')) return respuesta({ ids: ['drive-' + ++idsGenerados] });
    if (url.pathname.includes('/upload/drive/')) {
      const cuerpo = opciones.body.toString('utf8');
      const meta = JSON.parse(cuerpo.split('\r\n\r\n')[1].split('\r\n')[0]);
      expect(cuerpo).toContain(pdf.toString());
      if (archivos.has(meta.id)) return respuesta({}, 409);
      archivos.set(meta.id, meta);
      subidas.push(meta);
      return respuesta({ id: meta.id });
    }
    if (url.pathname.includes('/drive/')) {
      if (opciones.method === 'POST') {
        const meta = JSON.parse(opciones.body);
        archivos.set(meta.id, meta);
        return respuesta({ id: meta.id });
      }
      const encontrado = archivos.get(url.pathname.split('/').at(-1));
      return encontrado ? respuesta(encontrado) : respuesta({}, 404);
    }
    if (url.pathname.includes('/calendar/')) {
      const id = url.pathname.split('/').at(-1);
      if (opciones.method === 'GET') return eventos.has(id) ? respuesta(eventos.get(id)) : respuesta({}, 404);
      expect(url.searchParams.get('sendUpdates')).toBe('all');
      expect(url.searchParams.get('conferenceDataVersion')).toBe('1');
      operacionesCalendar.push(opciones.method);
      if (opciones.method === 'DELETE') {
        eventos.delete(id);
        return respuesta(null, 204);
      }
      const evento = JSON.parse(opciones.body);
      evento.id ??= id;
      evento.htmlLink = 'https://www.google.com/calendar/event?eid=prueba';
      // Google conserva la misma reunión si el requestId se repite (reprogramación)
      const anterior = eventos.get(evento.id);
      if (evento.conferenceData?.createRequest) {
        evento.hangoutLink = anterior?.hangoutLink ?? 'https://meet.google.com/abc-defg-' + String(eventos.size).padStart(3, 'h');
      }
      eventos.set(evento.id, evento);
      return respuesta(evento);
    }
    throw new Error('Destino externo inesperado.');
  };
  return {
    servicios: crearServiciosExternos(envPrueba, pedir),
    correos, eventos, operacionesCalendar, archivos, subidas, tokens: () => tokenSolicitado,
  };
}

beforeAll(async () => {
  await prepararDb();
  await cargarDemo();
  expect((await analista.post('/api/auth/login').send({ email: usuarioAnalista, password: 'Aqua2026' })).status).toBe(200);
  expect((await evaluador.post('/api/auth/login').send({ email: usuarioEvaluador, password: 'Aqua2026' })).status).toBe(200);
});
afterAll(cerrarDb);

it('integra confirmación, contacto, expediente privado y citación con proveedores simulados', async () => {
  const proveedores = proveedoresFicticios();
  const procesar = manejadoresDeIntegraciones(proveedores.servicios);
  const post = await publico.post('/api/postulaciones').field('ofertaId', '1')
    .field('nombre', 'Amalia Pérez').field('email', email).field('telefono', '+56911112222')
    .attach('cv', pdf, { filename: 'cv.pdf', contentType: 'application/pdf' });
  expect(post.status).toBe(201);
  const id = post.body.id;
  const { candidatoId } = (await analista.get('/api/gestion/postulaciones')).body[0];
  const documento = '/api/candidatos/' + candidatoId + '/documentos-drive';
  const gestion = '/api/gestion/postulaciones/' + id;
  expect((await publico.get(documento)).status).toBe(401);
  expect((await evaluador.get(documento)).status).toBe(403);
  expect((await analista.get(documento)).body.documentos[0]).toMatchObject({ nombre: 'cv.pdf', estado: 'pendiente' });
  expect((await analista.post(documento + '/sincronizar')).status).toBe(204);
  expect((await analista.post(documento).attach('documento', Buffer.from('Inválido'), 'informe.pdf')).status).toBe(400);
  const extra = await analista.post(documento).attach('documento', pdf, { filename: 'informe.pdf', contentType: 'application/pdf' });
  expect(extra.status).toBe(201);
  expect((await analista.get(documento + '/' + extra.body.id + '/archivo')).headers['content-type']).toContain('application/pdf');
  expect((await analista.get(documento + '/invalido/archivo')).status).toBe(404);
  expect((await analista.get(documento + '/2147483647/archivo')).status).toBe(404);
  expect((await analista.get('/api/candidatos/2147483647/documentos-drive')).status).toBe(404);
  expect((await evaluador.post(gestion + '/considerar-cv')).status).toBe(403);
  expect((await analista.post(gestion + '/considerar-cv')).status).toBe(204);
  expect((await analista.post(gestion + '/considerar-cv')).status).toBe(204);
  expect((await analista.post('/api/gestion/postulaciones/2147483647/considerar-cv')).status).toBe(404);

  const creada = await analista.post(gestion + '/solicitud');
  expect(creada.status).toBe(201);
  const ruta = '/api/solicitudes/' + creada.body.id;
  const datos = { responsableId: 3, fechaEntrevista: '2026-12-14', horaEntrevista: '10:30', duracionMinutos: 45 };
  expect((await analista.put(ruta).send({ ...datos, horaEntrevista: '27:00' })).status).toBe(400);
  expect((await analista.put(ruta).send({ ...datos, duracionMinutos: 10 })).status).toBe(400);
  expect((await analista.put(ruta).send({ ...datos, fechaEntrevista: null })).status).toBe(400);
  expect((await analista.put(ruta).send(datos)).status).toBe(200);
  expect((await analista.patch(ruta + '/etapa').send({ etapa: 'agendada' })).body.solicitud.estadoCalendario).toBe('pendiente');
  expect(proveedores.correos).toHaveLength(0);
  expect(await procesarIntegraciones(procesar)).toBe(6);

  const preseleccion = proveedores.correos.find(({ subject }) => subject.includes('considerado'));
  expect(preseleccion.to).toEqual([email]);
  expect(preseleccion.text).toContain('Te contactaremos');
  expect(proveedores.correos.find(({ subject }) => subject.includes('Recibimos')).text).toContain('CV en PDF fue recibido');
  expect((await analista.get('/api/gestion/postulaciones')).body[0]).toMatchObject({ correoRecepcion: 'pendiente', correoCvConsiderado: 'enviado' });
  await query("UPDATE integracion_tareas SET disponible_en = NOW() WHERE estado = 'pendiente'");
  expect(await procesarIntegraciones(procesar)).toBe(1);
  const recepcion = proveedores.correos.filter(({ subject }) => subject.includes('Recibimos'));
  expect(recepcion).toHaveLength(2);
  expect(recepcion[0].clave).toBe(recepcion[1].clave);
  expect(proveedores.tokens()).toBe(1);

  const expediente = (await analista.get(documento)).body;
  expect(expediente.carpeta).toMatchObject({ estado: 'enviado', url: expect.stringContaining('https://drive.google.com/') });
  expect(expediente.documentos).toHaveLength(2);
  expect(proveedores.subidas.map(({ parents }) => parents[0])).toEqual(['drive-1', 'drive-1']);
  expect(proveedores.archivos.get('drive-1').name).toBe('Amalia Pérez (' + candidatoId + ')');
  expect((await analista.get(ruta)).body).toMatchObject({ estadoCalendario: 'enviado',
    urlCalendario: expect.stringContaining('google.com/calendar/'), urlMeet: expect.stringMatching(/^https:\/\/meet\.google\.com\//) });
  const primerEvento = [...proveedores.eventos.values()][0];
  const enlaceMeetInicial = (await analista.get(ruta)).body.urlMeet;
  expect(primerEvento.conferenceData.createRequest).toEqual({ requestId: primerEvento.id, conferenceSolutionKey: { type: 'hangoutsMeet' } });
  expect(await query('SELECT url_meet FROM agenda_entrevistas WHERE solicitud_id = $1', [ruta.split('/').at(-1)]))
    .toMatchObject({ rows: [{ url_meet: enlaceMeetInicial }] });
  expect(primerEvento.attendees.map(({ email }) => email)).toEqual([usuarioAnalista, usuarioEvaluador, email]);
  expect(primerEvento.start).toEqual({ dateTime: '2026-12-14T10:30:00', timeZone: 'America/Santiago' });
  expect(primerEvento.end.dateTime).toBe('2026-12-14T11:15:00');
  expect(primerEvento.guestsCanSeeOtherGuests).toBe(false);

  expect((await analista.put(ruta).send({ ...datos, horaEntrevista: '' })).status).toBe(400);
  expect((await analista.put(ruta).send({ ...datos, horaEntrevista: '12:00' })).status).toBe(200);
  expect(await procesarIntegraciones(procesar)).toBe(1);
  expect(proveedores.eventos.get(primerEvento.id).start.dateTime).toBe('2026-12-14T12:00:00');
  expect((await analista.get(ruta)).body.urlMeet).toBe(enlaceMeetInicial);
  await query("UPDATE integracion_tareas SET estado = 'pendiente', disponible_en = NOW() WHERE id = (SELECT max(id) FROM integracion_tareas WHERE proveedor = 'calendario')");
  await procesarIntegraciones(procesar);
  expect(proveedores.operacionesCalendar).toEqual(['POST', 'PATCH']);
  expect((await analista.patch(ruta + '/etapa').send({ etapa: 'recibida' })).status).toBe(200);
  await procesarIntegraciones(procesar);
  expect(proveedores.operacionesCalendar).toEqual(['POST', 'PATCH', 'DELETE']);
  expect(proveedores.eventos.size).toBe(0);
  expect((await analista.get(ruta)).body.urlMeet).toBeNull();
  expect((await analista.post(ruta + '/calendario/reintentar')).status).toBe(204);
  expect((await evaluador.post(ruta + '/calendario/reintentar')).status).toBe(403);
}, 20000);

it('mueve un fallo permanente a revisión y permite reintentar desde la postulación', async () => {
  const { rows: [postulacion] } = await query('SELECT id FROM postulaciones ORDER BY id LIMIT 1');
  await query("UPDATE integracion_tareas SET estado = 'pendiente' WHERE clave = $1", ['correo:cv-considerado:' + postulacion.id]);
  const externo = crearServiciosExternos(envPrueba, async () => respuesta({}, 403));
  expect(await procesarIntegraciones(manejadoresDeIntegraciones(externo))).toBe(1);
  expect((await analista.get('/api/gestion/postulaciones')).body[0].correoCvConsiderado).toBe('fallo');
  await analista.post('/api/gestion/postulaciones/' + postulacion.id + '/considerar-cv').expect(204);
  expect((await analista.get('/api/gestion/postulaciones')).body[0].correoCvConsiderado).toBe('pendiente');
  await analista.post('/api/gestion/postulaciones/' + postulacion.id + '/reintentar-recepcion').expect(204);
  expect((await analista.get('/api/gestion/postulaciones')).body[0].correoRecepcion).toBe('enviado');
  await analista.post('/api/gestion/postulaciones/2147483647/reintentar-recepcion').expect(404);
  expect(await procesarIntegraciones({})).toBe(0);
  await iniciarProcesador({})();
});

it('crea el pool de Supabase con TLS verificado y conserva el certificado indicado', async () => {
  expect(crearPoolSupabase('')).toBeNull();
  const pool = crearPoolSupabase('postgresql://demo:demo@aws-0-test.pooler.supabase.com:5432/postgres?sslrootcert=./ca.crt');
  const url = new URL(pool.options.connectionString);
  expect(url.searchParams.get('sslmode')).toBe('verify-full');
  expect(url.searchParams.get('sslrootcert')).toBe('./ca.crt');
  await pool.end();
});

it('usa el certificado raíz en texto para Vercel y limita las conexiones por instancia', async () => {
  const pem = '-----BEGIN CERTIFICATE-----\\nAAAA\\n-----END CERTIFICATE-----';
  const pool = crearPoolSupabase('postgresql://demo:demo@aws-0-test.pooler.supabase.com:6543/postgres?sslmode=require&sslrootcert=./ca.crt',
    { ca: pem, serverless: true });
  const url = new URL(pool.options.connectionString);
  expect(url.searchParams.has('sslmode')).toBe(false);
  expect(url.searchParams.has('sslrootcert')).toBe(false);
  expect(pool.options.ssl).toEqual({ ca: '-----BEGIN CERTIFICATE-----\nAAAA\n-----END CERTIFICATE-----', rejectUnauthorized: true });
  expect(pool.options.max).toBe(3);
  await pool.end();
});

it('autoriza Calendar con su propio cliente sin activar Drive', async () => {
  const env = {
    GOOGLE_CALENDAR_CLIENT_ID: 'id-calendario',
    GOOGLE_CALENDAR_CLIENT_SECRET: 'secreto-ficticio',
    GOOGLE_CALENDAR_REFRESH_TOKEN: 'token-solo-calendario',
    GOOGLE_CALENDAR_ID: 'primary',
  };
  const servicios = crearServiciosExternos(env, async (direccion, opciones) => {
    const url = new URL(direccion);
    if (url.hostname === 'oauth2.googleapis.com') {
      expect(opciones.body.get('client_id')).toBe(env.GOOGLE_CALENDAR_CLIENT_ID);
      expect(opciones.body.get('refresh_token')).toBe(env.GOOGLE_CALENDAR_REFRESH_TOKEN);
      return respuesta({ access_token: 'acceso-calendario' });
    }
    expect(url.pathname).toContain('/calendar/v3/calendars/primary/events/');
    expect(opciones.headers.Authorization).toBe('Bearer acceso-calendario');
    return respuesta({ id: 'evento-ficticio', extendedProperties: { private: { aquachileRevision: '1' } } });
  });
  expect(servicios.activas).toEqual({ correo: false, calendario: true, drive: false, proveedorCorreo: null });
  const evento = await servicios.agendar('evento-ficticio', { extendedProperties: { private: { aquachileRevision: '1' } } });
  expect(evento.id).toBe('evento-ficticio');
});

it('vuelve a leer el evento si Google deja la reunión de Meet pendiente', async () => {
  const env = {
    GOOGLE_CALENDAR_CLIENT_ID: 'id', GOOGLE_CALENDAR_CLIENT_SECRET: 'secreto', GOOGLE_CALENDAR_REFRESH_TOKEN: 'token',
    GOOGLE_CALENDAR_ID: 'primary', GOOGLE_MEET_ESPERA_MS: '0',
  };
  const llamadas = [];
  const servicios = crearServiciosExternos(env, async (direccion, opciones) => {
    const url = new URL(direccion);
    if (url.hostname === 'oauth2.googleapis.com') return respuesta({ access_token: 'acceso' });
    llamadas.push(opciones.method ?? 'GET');
    if (llamadas.length === 1) return respuesta({}, 404);
    if (opciones.method === 'POST') {
      return respuesta({ id: 'ev', conferenceData: { createRequest: { status: { statusCode: 'pending' } } } });
    }
    return respuesta({ id: 'ev', conferenceData: { entryPoints: [
      { entryPointType: 'phone', uri: 'tel:+56-2-0000' }, { entryPointType: 'video', uri: 'https://meet.google.com/xyz-abcd-efg' },
    ] } });
  });
  const evento = await servicios.agendar('ev', { extendedProperties: { private: { aquachileRevision: '1' } } });
  expect(llamadas).toEqual(['GET', 'POST', 'GET']);
  expect(enlaceMeet(evento)).toBe('https://meet.google.com/xyz-abcd-efg');
});

it('solo acepta enlaces de meet.google.com', () => {
  expect(enlaceMeet({ hangoutLink: 'https://meet.google.com/abc-defg-hij' })).toBe('https://meet.google.com/abc-defg-hij');
  expect(enlaceMeet({ hangoutLink: 'https://evil.example/meet' })).toBeNull();
  expect(enlaceMeet({})).toBeNull();
  expect(enlaceMeet(null)).toBeNull();
});
