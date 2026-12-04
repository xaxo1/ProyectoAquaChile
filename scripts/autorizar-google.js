import 'dotenv/config';
import { createHash, randomBytes } from 'node:crypto';
import { readFile, writeFile } from 'node:fs/promises';
import { createServer } from 'node:http';

const puerto = 43175;
const host = '127.0.0.1';
const redireccion = `http://${host}:${puerto}/google/callback`;
const soloCalendario = process.argv.includes('--solo-calendario');
const opcionArchivo = process.argv.indexOf('--credenciales');
const archivoCredenciales = opcionArchivo >= 0 ? process.argv[opcionArchivo + 1] : null;
const prefijo = soloCalendario ? 'GOOGLE_CALENDAR_' : 'GOOGLE_';
let clientId = process.env[prefijo + 'CLIENT_ID'] || process.env.GOOGLE_CLIENT_ID;
let clientSecret = process.env[prefijo + 'CLIENT_SECRET'] || process.env.GOOGLE_CLIENT_SECRET;
if (opcionArchivo >= 0) {
  try {
    const { web } = JSON.parse(await readFile(archivoCredenciales, 'utf8'));
    if (!web?.client_id || !web.client_secret || !web.redirect_uris?.includes(redireccion)) {
      throw new Error('Cliente OAuth incompatible.');
    }
    ({ client_id: clientId, client_secret: clientSecret } = web);
  } catch {
    console.error('Usa el JSON descargado de un cliente OAuth Aplicación web con esta redirección: ' + redireccion);
    process.exit(1);
  }
}
if (!clientId || !clientSecret) {
  console.error('Completa GOOGLE_CLIENT_ID y GOOGLE_CLIENT_SECRET en .env, o usa --credenciales con el JSON de Google.');
  process.exit(1);
}

const alcance = ['https://www.googleapis.com/auth/calendar.events'];
// Drive guarda los expedientes y Gmail envía los avisos desde la misma cuenta del equipo
if (!soloCalendario) alcance.push('https://www.googleapis.com/auth/drive.file', 'https://www.googleapis.com/auth/gmail.send');
// openid y email solo sirven para saber qué cuenta autorizó y usarla como remitente
const identidad = soloCalendario ? [] : ['openid', 'email'];
const state = randomBytes(24).toString('base64url');
const verificador = randomBytes(32).toString('base64url');
const reto = createHash('sha256').update(verificador).digest('base64url');

const enlace = new URL('https://accounts.google.com/o/oauth2/v2/auth');
enlace.search = new URLSearchParams({
  client_id: clientId, redirect_uri: redireccion, response_type: 'code', scope: [...alcance, ...identidad].join(' '),
  access_type: 'offline', prompt: 'consent', state, code_challenge: reto, code_challenge_method: 'S256',
});

let usado = false;
const listener = createServer(async (req, res) => {
  const url = new URL(req.url, redireccion);
  if (url.pathname !== '/google/callback') return res.writeHead(404).end();
  res.setHeader('Cache-Control', 'no-store');
  res.setHeader('Referrer-Policy', 'no-referrer');
  res.setHeader('Content-Type', 'text/plain; charset=utf-8');
  if (usado || url.searchParams.get('state') !== state) return res.writeHead(400).end('Solicitud de autorización inválida.');
  usado = true;
  try {
    const code = url.searchParams.get('code');
    if (!code) throw new Error('Faltó la autorización de Google.');
    const respuesta = await fetch('https://oauth2.googleapis.com/token', {
      method: 'POST', signal: AbortSignal.timeout(15000),
      body: new URLSearchParams({
        client_id: clientId, client_secret: clientSecret, code, grant_type: 'authorization_code',
        redirect_uri: redireccion, code_verifier: verificador,
      }),
    });
    const token = await respuesta.json();
    if (!respuesta.ok || !token.refresh_token || !alcance.every((item) => token.scope?.split(' ').includes(item))) {
      throw new Error('Google no entregó los permisos solicitados. Revisa los permisos y el cliente OAuth.');
    }
    const archivo = await readFile('.env', 'utf8').catch((error) => {
      if (error.code !== 'ENOENT') throw error;
      return '';
    });
    // El id_token llega directo desde Google por HTTPS; solo se lee el correo de la cuenta
    let cuenta = null;
    try {
      cuenta = JSON.parse(Buffer.from(token.id_token.split('.')[1], 'base64url').toString('utf8')).email ?? null;
    } catch {
      cuenta = null;
    }
    const variables = {
      ...(archivoCredenciales && { [prefijo + 'CLIENT_ID']: clientId, [prefijo + 'CLIENT_SECRET']: clientSecret }),
      [prefijo + 'REFRESH_TOKEN']: token.refresh_token,
      ...(!process.env.GOOGLE_CALENDAR_ID && { GOOGLE_CALENDAR_ID: 'primary' }),
      ...(cuenta && !soloCalendario && { GMAIL_REMITENTE: cuenta }),
      ...(cuenta && !soloCalendario && !process.env.CORREO_EQUIPO && { CORREO_EQUIPO: cuenta }),
    };
    const lineas = archivo.split(/\r?\n/).filter((linea) => {
      const clave = linea.match(/^\s*(?:export\s+)?([A-Z0-9_]+)\s*=/)?.[1];
      return !Object.hasOwn(variables, clave);
    });
    const contenido = lineas.join('\n').trimEnd();
    const nuevas = Object.entries(variables).map(([clave, valor]) => clave + '=' + JSON.stringify(valor));
    await writeFile('.env', [contenido, ...nuevas, ''].filter((linea, i) => linea || i > 0).join('\n'),
      { encoding: 'utf8', mode: 0o600 });
    console.log('Autorización guardada en .env.' + (cuenta ? ' Cuenta del equipo: ' + cuenta : ''));
    res.end('Google autorizado. Ya puedes cerrar esta pestaña.');
  } catch (error) {
    process.exitCode = 1;
    console.error(error.message.startsWith('Google no') || error.message.startsWith('Faltó') ? error.message : 'No se pudo completar la autorización.');
    res.writeHead(400).end('La autorización no se completó. Revisa la terminal.');
  } finally {
    clearTimeout(expiracion);
    listener.close();
  }
});

const expiracion = setTimeout(() => {
  console.error('La autorización expiró. Vuelve a iniciar el comando.');
  process.exitCode = 1;
  listener.close();
}, 600_000);

listener.on('error', () => {
  clearTimeout(expiracion);
  console.error('No se pudo abrir el puerto local de autorización.');
  process.exitCode = 1;
});
listener.listen(puerto, host, () => console.log('Abre este enlace con la cuenta de Google que administrará ' +
  (soloCalendario ? 'el calendario' : 'las entrevistas y los documentos') + ':\n' + enlace.href));
