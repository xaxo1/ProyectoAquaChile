import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { once } from 'node:events';
import { existsSync } from 'node:fs';
import { mkdir, mkdtemp, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { createInterface } from 'node:readline';
import { chromium } from 'playwright';

const muestra = 'docs/demo/CV-Isabel-Fuentes.pdf';
const capturas = process.env.AQUACHILE_CAPTURAS;
const temporal = await mkdtemp(path.join(tmpdir(), 'aquachile-e2e-'));
const baseLocal = path.join(temporal, 'postgresql');
const tituloOferta = 'Técnico de refrigeración';
let servidor;
let navegador;

function levantarServidor() {
  servidor = spawn(process.execPath, ['server/index.js', '--demo'], {
    env: { ...process.env, NODE_ENV: 'development', DATABASE_URL: '', DB_LOCAL_DIR: baseLocal,
      APP_ORIGIN: '', PORT: '0', HOST: '127.0.0.1' },
    stdio: ['ignore', 'pipe', 'pipe'],
    windowsHide: true,
  });
  const salida = createInterface({ input: servidor.stdout });
  servidor.stderr.pipe(process.stderr, { end: false });
  return new Promise((resolve, reject) => {
    const timeout = setTimeout(() => reject(new Error('El servidor no inició a tiempo.')), 25000);
    servidor.once('error', reject);
    servidor.once('exit', (code) => {
      clearTimeout(timeout);
      reject(new Error('El servidor terminó antes de iniciar: ' + code));
    });
    salida.on('line', (linea) => {
      const url = linea.match(/AquaChile en (http:\/\/\S+)/)?.[1];
      if (url) {
        clearTimeout(timeout);
        resolve(url);
      }
    });
  });
}

async function apagarServidor() {
  if (servidor?.exitCode === null && servidor.signalCode === null) {
    const terminado = once(servidor, 'exit');
    servidor.kill();
    await terminado;
  }
}

const boton = (pagina, name) => pagina.getByRole('button', { name, exact: true });
const enlace = (pagina, name) => pagina.getByRole('link', { name, exact: true });
const titulo = (pagina, name) => pagina.getByRole('heading', { name, level: 1, exact: true }).waitFor();
const campo = (pagina, label) => pagina.getByLabel(label, { exact: true });

async function captura(pagina, nombre) {
  if (!capturas) return;
  await mkdir(capturas, { recursive: true });
  await pagina.screenshot({ path: path.join(capturas, nombre + '.png'), animations: 'disabled', fullPage: false });
}

async function login(pagina, base, correo) {
  await pagina.goto(base + '/login');
  await titulo(pagina, 'Iniciar sesión');
  await campo(pagina, 'Correo').fill(correo);
  await campo(pagina, 'Contraseña').fill('Aqua2026');
  await boton(pagina, 'Ingresar').click();
  await titulo(pagina, 'Panel de evaluaciones');
  // Primer ingreso en este navegador: se abre el tutorial guiado. Se comprueba y se omite para seguir el flujo.
  const tutorial = pagina.getByRole('dialog');
  if (await tutorial.waitFor({ timeout: 5000 }).then(() => true, () => false)) {
    await boton(pagina, 'Omitir tutorial').click();
    await tutorial.waitFor({ state: 'detached' });
  }
}

const erroresPagina = [];
function registrarErrores(pagina) {
  pagina.setDefaultTimeout(15000);
  pagina.on('pageerror', (error) => erroresPagina.push(error.message));
}

try {
  assert.ok(existsSync('dist/index.html'), 'Ejecuta npm run build antes de esta prueba.');
  const base = await levantarServidor();
  const edge = process.env['ProgramFiles(x86)'] &&
    path.join(process.env['ProgramFiles(x86)'], 'Microsoft/Edge/Application/msedge.exe');
  navegador = await chromium.launch({ headless: true, executablePath: process.env.AQUACHILE_CHROMIUM ||
    (edge && existsSync(edge) ? edge : undefined) });
  const equipo = await navegador.newContext({ viewport: { width: 1440, height: 1000 }, reducedMotion: 'reduce' });
  const analista = await equipo.newPage();
  registrarErrores(analista);

  await analista.goto(base + '/login');
  await titulo(analista, 'Iniciar sesión');
  await captura(analista, '01-acceso-interno');
  await login(analista, base, 'paula.herrera@demo.cl');
  await analista.reload();
  await titulo(analista, 'Panel de evaluaciones');
  assert.equal(await analista.evaluate(() => localStorage.getItem('aquachile-sesion')), null);
  const cookie = (await equipo.cookies()).find((item) => item.name === 'aquachile_sesion');
  assert.ok(cookie?.httpOnly && cookie.sameSite === 'Strict');
  await enlace(analista, 'Ofertas').click();
  await enlace(analista, 'Nueva oferta').click();
  await titulo(analista, 'Nueva oferta');
  for (const [label, dato] of [
    ['Cargo', tituloOferta], ['Ubicación', 'Planta Calbuco'], ['Cupos', '2'],
    ['Sueldo o rango salarial', '$980.000 a $1.180.000 CLP brutos'],
    ['Descripción', 'Mantén en funcionamiento los equipos de refrigeración que apoyan la producción en planta.'],
    ['Funciones principales', 'Inspeccionar equipos. Diagnosticar fallas y ejecutar el mantenimiento preventivo.'],
    ['Requisitos', 'Formación técnica y experiencia en refrigeración industrial. Conocimientos de seguridad y diagnóstico eléctrico.'],
    ['Beneficios', 'Transporte de acercamiento, alimentación en turno y capacitación técnica.'],
  ]) await campo(analista, label).fill(dato);
  await campo(analista, 'Categoría').selectOption('Técnico A');
  await campo(analista, 'Modalidad').selectOption('Presencial');
  await boton(analista, 'Crear borrador').click();
  const filaOferta = analista.getByRole('row').filter({ hasText: tituloOferta });
  await filaOferta.getByRole('button', { name: 'Publicar', exact: true }).click();
  await filaOferta.getByText('Publicada', { exact: true }).waitFor();
  await captura(analista, '02-gestion-ofertas');
  await filaOferta.getByRole('link', { name: 'Editar', exact: true }).click();
  await boton(analista, 'Sugerir preguntas con IA').click();
  await analista.getByText('Similitud TF-IDF con perfiles de competencia').waitFor();
  await captura(analista, '06-preguntas-ia');
  console.log('OK · Login, sesión tras recarga, creación, publicación y preguntas de IA.');

  const visita = await navegador.newContext({ viewport: { width: 1440, height: 1000 }, reducedMotion: 'reduce' });
  const portal = await visita.newPage();
  registrarErrores(portal);
  await portal.goto(base + '/oportunidades');
  await enlace(portal, 'Ver oferta de ' + tituloOferta).waitFor();
  await captura(portal, '03-portal');
  await campo(portal, 'Buscar ofertas').fill('refrigeracion');
  await campo(portal, 'Categoría').selectOption('Técnico A');
  await portal.getByText('1 oferta disponible', { exact: true }).waitFor();
  await enlace(portal, 'Ver oferta de ' + tituloOferta).click();
  await titulo(portal, tituloOferta);
  await captura(portal, '04-detalle-oferta');
  await enlace(portal, 'Postular').click();
  await titulo(portal, 'Postula a esta oferta');
  await boton(portal, 'Confirmar postulación').click();
  await portal.getByText('Adjunta tu CV en PDF.', { exact: true }).waitFor();
  await portal.reload();
  await titulo(portal, 'Postula a esta oferta');
  await campo(portal, 'Nombre completo').fill('Isabel Fuentes');
  await campo(portal, 'Correo electrónico').fill('isabel.fuentes@example.test');
  await campo(portal, 'Teléfono de contacto').fill('+56911112222');
  await campo(portal, 'CV en PDF').setInputFiles(muestra);
  await captura(portal, '05-postulacion');
  await boton(portal, 'Confirmar postulación').click();
  await titulo(portal, 'Postulación recibida');

  await enlace(analista, 'Postulaciones').click();
  const filaPost = analista.getByRole('row').filter({ hasText: 'Isabel Fuentes' });
  await filaPost.waitFor();
  await captura(analista, '07-postulaciones');
  const rutaCv = await filaPost.getByRole('link', { name: 'Descargar CV' }).getAttribute('href');
  assert.equal((await visita.request.get(base + rutaCv)).status(), 401);
  const [descarga] = await Promise.all([
    analista.waitForEvent('download'), filaPost.getByRole('link', { name: 'Descargar CV' }).click(),
  ]);
  assert.equal(descarga.suggestedFilename(), 'CV-Isabel-Fuentes.pdf');
  assert.deepEqual(await readFile(await descarga.path()), await readFile(muestra));
  // IA: preguntas leyendo el texto del CV recibido
  await filaPost.getByRole('button', { name: 'Más acciones para Isabel Fuentes' }).click();
  await analista.getByRole('menuitem', { name: 'Preguntas con IA según CV' }).click();
  const panelIa = analista.getByRole('region', { name: 'Preguntas sugeridas según el CV' });
  await panelIa.getByText(/Coincidencia orientativa con la oferta/).waitFor();
  await panelIa.getByText(/En tu CV indicas: «/).first().waitFor();
  await captura(analista, '13-preguntas-ia-cv');
  await panelIa.getByRole('button', { name: 'Cerrar preguntas' }).click();
  await filaPost.getByRole('button', { name: 'Más acciones para Isabel Fuentes' }).click();
  await analista.getByRole('menuitem', { name: 'Considerar CV y avisar', exact: true }).click();
  await boton(analista, 'Confirmar aviso').click();
  await filaPost.getByText('CV considerado: En cola').waitFor();
  await filaPost.getByRole('link', { name: 'Isabel Fuentes', exact: true }).click();
  await boton(analista, 'Ver carpeta y documentos').click();
  await analista.getByText(/Google Drive está sin configurar/).waitFor();
  await campo(analista, 'Documento PDF').setInputFiles({
    name: 'Informe-ficticio.pdf', mimeType: 'application/pdf', buffer: await readFile(muestra),
  });
  await boton(analista, 'Adjuntar documento').click();
  await enlace(analista, 'Informe-ficticio.pdf').waitFor();
  await enlace(analista, 'Postulaciones').click();
  await filaPost.getByRole('button', { name: 'Crear solicitud' }).click();
  await titulo(analista, 'Isabel Fuentes');
  const rutaSolicitud = new URL(analista.url()).pathname;
  assert.equal(await boton(analista, 'Pasar a entrevista agendada').isDisabled(), true);
  await campo(analista, 'Evaluador responsable').selectOption({ label: 'Camila Rojas' });
  await campo(analista, 'Fecha de entrevista').fill('2026-11-28');
  await campo(analista, 'Hora de entrevista').fill('10:30');
  await campo(analista, 'Duración en minutos').fill('45');
  await campo(analista, 'Observaciones de la solicitud').fill('Postulación de demostración para la evaluación parcial.');
  await boton(analista, 'Guardar').click();
  await boton(analista, 'Pasar a entrevista agendada').click();
  await boton(analista, 'Pasar a entrevista realizada').waitFor();
  await analista.getByText('Google Calendar está sin configurar.', { exact: true }).waitFor();
  await captura(analista, '08-solicitud');
  await boton(analista, 'Salir').click();
  await titulo(analista, 'Iniciar sesión');
  assert.equal((await equipo.request.get(base + rutaCv)).status(), 401);
  console.log('OK · Portal, CV descargado byte a byte, preguntas de IA según CV, aviso y expediente en cola, solicitud, citación y sesión.');

  const profesional = await navegador.newContext({ viewport: { width: 1440, height: 1000 }, reducedMotion: 'reduce' });
  const eva = await profesional.newPage();
  registrarErrores(eva);
  await login(eva, base, 'camila.rojas@demo.cl');
  assert.equal((await profesional.request.get(base + rutaCv)).status(), 403);
  await eva.goto(base + rutaSolicitud);
  await titulo(eva, 'Isabel Fuentes');
  await boton(eva, 'Pasar a entrevista realizada').click();
  await campo(eva, 'Resultado').selectOption('Recomendado con observaciones');
  await campo(eva, 'Observaciones de la entrevista').fill('Explicó las medidas de seguridad y el procedimiento para verificar una falla en el equipo.');
  await boton(eva, 'Guardar evaluación').click();
  await boton(eva, 'Pasar a informe enviado').click();
  await eva.getByText('Estado: Finalizada', { exact: true }).waitFor();
  await captura(eva, '09-evaluacion');
  await enlace(eva, 'Panel').click();
  await titulo(eva, 'Panel de evaluaciones');
  await captura(eva, '10-dashboard');
  console.log('OK · Permisos del evaluador, entrevista, evaluación finalizada y dashboard.');

  await portal.goto(base + '/api/docs/');
  await portal.getByRole('heading', { name: /AquaChile/ }).waitFor();
  await captura(portal, '11-swagger');
  const telefono = await navegador.newContext({ viewport: { width: 392, height: 850 }, isMobile: true,
    deviceScaleFactor: 1, hasTouch: true, reducedMotion: 'reduce' });
  const movil = await telefono.newPage();
  registrarErrores(movil);
  await movil.goto(base + '/oportunidades');
  await enlace(movil, 'Ver oferta de ' + tituloOferta).waitFor();
  assert.equal(await movil.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth), true);
  await captura(movil, '12-portal-movil');

  await apagarServidor();
  const reiniciado = await levantarServidor();
  await login(analista, reiniciado, 'paula.herrera@demo.cl');
  const guardado = await equipo.request.get(reiniciado + rutaCv);
  assert.equal(guardado.status(), 200);
  assert.deepEqual(await guardado.body(), await readFile(muestra));
  const evaluacion = await equipo.request.get(reiniciado + '/api' + rutaSolicitud);
  assert.equal((await evaluacion.json()).evaluacion.estado, 'Finalizada');
  assert.deepEqual(erroresPagina, []);
  console.log('OK · Swagger, portal móvil y persistencia del CV y evaluación tras reiniciar el servidor.');
} finally {
  await navegador?.close();
  await apagarServidor();
  if (path.dirname(temporal) === path.resolve(tmpdir()) && path.basename(temporal).startsWith('aquachile-e2e-')) {
    await rm(temporal, { recursive: true, force: true, maxRetries: 4 });
  }
}
