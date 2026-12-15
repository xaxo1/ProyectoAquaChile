import { createHash, randomUUID } from 'node:crypto';

const RESEND = 'https://api.resend.com/emails';
const GMAIL = 'https://gmail.googleapis.com/gmail/v1/users/me/messages/send';
const GOOGLE_TOKEN = 'https://oauth2.googleapis.com/token';
const GOOGLE_API = 'https://www.googleapis.com';
const drive = GOOGLE_API + '/drive/v3/files';
const upload = GOOGLE_API + '/upload/drive/v3/files';
const camposDrive = 'id,webViewLink,trashed';
const esperar = (ms) => new Promise((resolver) => setTimeout(resolver, ms));

function credencialesGoogle(env, calendario = false) {
  return calendario ? {
    id: env.GOOGLE_CALENDAR_CLIENT_ID || env.GOOGLE_CLIENT_ID,
    secreto: env.GOOGLE_CALENDAR_CLIENT_SECRET || env.GOOGLE_CLIENT_SECRET,
    token: env.GOOGLE_CALENDAR_REFRESH_TOKEN || env.GOOGLE_REFRESH_TOKEN,
  } : { id: env.GOOGLE_CLIENT_ID, secreto: env.GOOGLE_CLIENT_SECRET, token: env.GOOGLE_REFRESH_TOKEN };
}

export function configuracionIntegraciones(env = process.env) {
  if (env === process.env && process.argv.includes('--demo')) {
    return { correo: false, calendario: false, drive: false, proveedorCorreo: null };
  }
  const completa = ({ id, secreto, token }) => Boolean(id && secreto && token);
  const resend = Boolean(env.RESEND_API_KEY && env.RESEND_FROM_EMAIL);
  // Gmail usa la misma autorización OAuth de Google que Drive (permiso gmail.send)
  const gmail = Boolean(env.GMAIL_REMITENTE && completa(credencialesGoogle(env)));
  return {
    proveedorCorreo: resend ? 'Resend' : gmail ? 'Gmail' : null,
    correo: resend || gmail,
    calendario: Boolean(env.GOOGLE_CALENDAR_ID && completa(credencialesGoogle(env, true))),
    drive: completa(credencialesGoogle(env)),
  };
}

// Mensaje MIME en UTF-8 codificado en base64url, como lo pide la API de Gmail
export function mensajeGmail(remitente, destinatario, asunto, texto) {
  const encabezado = (valor) => '=?UTF-8?B?' + Buffer.from(valor, 'utf8').toString('base64') + '?=';
  const limpio = (valor) => String(valor).replace(/[\r\n]/g, ' ');
  const mime = [
    'From: ' + encabezado('AquaChile Reclutamiento') + ' <' + limpio(remitente) + '>',
    'To: ' + limpio(destinatario),
    'Subject: ' + encabezado(limpio(asunto)),
    'MIME-Version: 1.0',
    'Content-Type: text/plain; charset=UTF-8',
    'Content-Transfer-Encoding: base64',
    '',
    Buffer.from(texto, 'utf8').toString('base64'),
  ].join('\r\n');
  return Buffer.from(mime, 'utf8').toString('base64url');
}

export class ErrorProveedor extends Error {
  constructor(proveedor, status) {
    super(proveedor + ' devolvió HTTP ' + status + '.');
    this.status = status;
    this.reintentable = [408, 409, 425, 429].includes(status) || status >= 500;
  }
}

export function crearServiciosExternos(env = process.env, pedir = fetch) {
  const esperaMeet = Number(env.GOOGLE_MEET_ESPERA_MS ?? 1500);
  const activas = configuracionIntegraciones(env);
  const accesos = new Map();
  async function solicitar(proveedor, url, opciones = {}, aceptados = []) {
    const respuesta = await pedir(url, { ...opciones, signal: AbortSignal.timeout(12000) });
    if (!respuesta.ok) {
      if (aceptados.includes(respuesta.status)) return null;
      throw new ErrorProveedor(proveedor, respuesta.status);
    }
    if (respuesta.status === 204) return {};
    return respuesta.json();
  }

  async function tokenGoogle(proveedor) {
    const { id, secreto, token } = credencialesGoogle(env, proveedor === 'Google Calendar');
    if (!id || !secreto || !token) throw new ErrorProveedor('Google OAuth', 401);
    const clave = id + ':' + token;
    const guardado = accesos.get(clave);
    if (guardado?.expira > Date.now()) return guardado.token;
    if (guardado?.pendiente) return guardado.pendiente;
    const pendiente = solicitar('Google OAuth', GOOGLE_TOKEN, {
      method: 'POST', body: new URLSearchParams({
        client_id: id, client_secret: secreto, refresh_token: token, grant_type: 'refresh_token',
      }),
    }).then((respuesta) => {
      if (!respuesta.access_token) throw new ErrorProveedor('Google OAuth', 502);
      accesos.set(clave, { token: respuesta.access_token, expira: Date.now() + (Number(respuesta.expires_in || 3600) - 60) * 1000 });
      return respuesta.access_token;
    }).catch((error) => {
      accesos.delete(clave);
      throw error;
    });
    accesos.set(clave, { pendiente });
    return pendiente;
  }

  async function google(proveedor, url, { method = 'GET', datos, body, tipo = 'application/json' } = {}, aceptados = []) {
    return solicitar(proveedor, url, {
      method,
      headers: { Authorization: 'Bearer ' + await tokenGoogle(proveedor), ...((body || datos) && { 'Content-Type': tipo }) },
      body: body ?? (datos ? JSON.stringify(datos) : undefined),
    }, aceptados);
  }

  const calendario = GOOGLE_API + '/calendar/v3/calendars/' + encodeURIComponent(env.GOOGLE_CALENDAR_ID ?? '') + '/events';
  // conferenceDataVersion=1 permite que Google cree y devuelva el enlace de Meet del evento
  const conInvitaciones = '?sendUpdates=all&conferenceDataVersion=1';
  const urlsDrive = '?fields=' + camposDrive;

  async function confirmarArchivo(id) {
    const archivo = await google('Google Drive', drive + '/' + encodeURIComponent(id) + urlsDrive, {}, [404]);
    if (archivo?.trashed) throw new ErrorProveedor('Google Drive', 410);
    return archivo;
  }

  return {
    activas,

    async correo(clave, { destinatario, asunto, texto }) {
      if (activas.proveedorCorreo === 'Gmail') {
        const mensaje = mensajeGmail(env.GMAIL_REMITENTE, destinatario, asunto, texto);
        return google('Gmail', GMAIL, { method: 'POST', datos: { raw: mensaje } });
      }
      const idempotencia = createHash('sha256').update(clave).digest('hex');
      return solicitar('Resend', RESEND, {
        method: 'POST',
        headers: { Authorization: 'Bearer ' + env.RESEND_API_KEY, 'Content-Type': 'application/json', 'Idempotency-Key': idempotencia },
        body: JSON.stringify({ from: env.RESEND_FROM_EMAIL, to: [destinatario], subject: asunto, text: texto }),
      });
    },

    async reservarIdDrive() {
      const datos = await google('Google Drive', drive + '/generateIds?count=1&space=drive&type=files');
      if (!datos.ids?.[0]) throw new ErrorProveedor('Google Drive', 502);
      return datos.ids[0];
    },

    async carpetaDrive(id, nombre) {
      const existe = await confirmarArchivo(id);
      if (existe) return existe;
      const datos = { id, name: nombre, mimeType: 'application/vnd.google-apps.folder' };
      if (env.GOOGLE_DRIVE_PARENT_ID) datos.parents = [env.GOOGLE_DRIVE_PARENT_ID];
      return await google('Google Drive', drive + urlsDrive, { method: 'POST', datos }, [409])
        ?? await confirmarArchivo(id);
    },

    async archivoDrive(id, carpeta, nombre, contenido) {
      const existe = await confirmarArchivo(id);
      if (existe) return existe;
      const frontera = 'aq-' + randomUUID();
      const metadatos = JSON.stringify({ id, name: nombre, parents: [carpeta], mimeType: 'application/pdf' });
      const cuerpo = Buffer.concat([
        Buffer.from(`--${frontera}\r\nContent-Type: application/json; charset=UTF-8\r\n\r\n${metadatos}\r\n--${frontera}\r\nContent-Type: application/pdf\r\n\r\n`),
        Buffer.from(contenido), Buffer.from(`\r\n--${frontera}--\r\n`),
      ]);
      return await google('Google Drive', upload + '?uploadType=multipart&fields=' + camposDrive, {
        method: 'POST', body: cuerpo, tipo: 'multipart/related; boundary=' + frontera,
      }, [409]) ?? await confirmarArchivo(id);
    },

    async agendar(id, evento) {
      const enlace = calendario + '/' + encodeURIComponent(id);
      // Google puede dejar la reunión de Meet "pending" unos instantes: se vuelve a leer el evento una vez
      const conMeet = async (resultado) => resultado?.conferenceData?.createRequest?.status?.statusCode === 'pending'
        ? (await esperar(esperaMeet), await google('Google Calendar', enlace)) : resultado;
      let actual = await google('Google Calendar', enlace, {}, [404, 410]);
      if (!actual || actual.status === 'cancelled') {
        const creado = await google('Google Calendar', calendario + conInvitaciones, {
          method: 'POST', datos: { ...evento, id },
        }, [409]);
        if (creado) return conMeet(creado);
        actual = await google('Google Calendar', enlace);
      }
      if (actual.extendedProperties?.private?.aquachileRevision === evento.extendedProperties.private.aquachileRevision) return actual;
      return conMeet(await google('Google Calendar', enlace + conInvitaciones, { method: 'PATCH', datos: { ...evento, status: 'confirmed' } }));
    },

    async cancelar(id) {
      await google('Google Calendar', calendario + '/' + encodeURIComponent(id) + conInvitaciones,
        { method: 'DELETE' }, [404, 410]);
    },
  };
}
