import { createHmac, randomUUID, timingSafeEqual } from 'node:crypto';

/**
 * Simulación del inicio de sesión corporativo con Microsoft Entra ID (OpenID Connect).
 *
 * En producción, Entra ID autentica a la persona y devuelve un ID token firmado (JWT). El backend
 * valida emisor, audiencia, inquilino, vigencia y nonce, y luego asigna el rol a partir del claim
 * `roles` (App Roles). Aquí el backend hace de proveedor de identidad: emite un token con los mismos
 * claims y lo valida con las mismas reglas. Migrar implica cambiar `emitirTokenSimulado` por el flujo
 * real (MSAL) y la firma HMAC por la verificación con las claves públicas de Entra ID (JWKS).
 * Detalles en docs/MIGRACION-ENTRA-ID.md.
 */

export const TENANT_SIMULADO = '00000000-0000-4000-8000-0000000a9ac1';
export const CLIENTE_SIMULADO = 'aquachile-reclutamiento';
const EMISOR = `https://login.microsoftonline.com/${TENANT_SIMULADO}/v2.0`;
const VIGENCIA_SEGUNDOS = 300;

// App Roles que se definirían en el registro de la aplicación en Entra ID
export const ROLES_APP = { analista: 'AquaChile.Analista', evaluador: 'AquaChile.Evaluador' };
const ROL_POR_APP_ROLE = Object.fromEntries(Object.entries(ROLES_APP).map(([rol, appRole]) => [appRole, rol]));

/** La simulación nunca queda abierta en producción salvo que se active explícitamente. */
export function entraSimuladoDisponible(env = process.env) {
  return env.ENTRA_SIMULADO === 'true' || (env.NODE_ENV !== 'production' && env.ENTRA_SIMULADO !== 'false');
}

const base64url = (datos) => Buffer.from(JSON.stringify(datos)).toString('base64url');
const firmar = (contenido, secreto) => createHmac('sha256', secreto).update(contenido).digest('base64url');

/** Emite un ID token con la forma de los de Entra ID v2.0 para una cuenta corporativa existente. */
export function emitirTokenSimulado(usuario, nonce, secreto, ahora = Date.now()) {
  const iat = Math.floor(ahora / 1000);
  const claims = {
    iss: EMISOR,
    aud: CLIENTE_SIMULADO,
    tid: TENANT_SIMULADO,
    oid: randomUUID(),
    sub: 'simulado-' + usuario.id,
    preferred_username: usuario.email,
    name: usuario.nombre,
    roles: [ROLES_APP[usuario.rol]].filter(Boolean),
    nonce,
    iat,
    nbf: iat,
    exp: iat + VIGENCIA_SEGUNDOS,
  };
  const contenido = base64url({ alg: 'HS256', typ: 'JWT', kid: 'simulado' }) + '.' + base64url(claims);
  return contenido + '.' + firmar(contenido, secreto);
}

/** Valida el ID token igual que se validaría uno real; devuelve el correo y el rol, o lanza un error. */
export function validarTokenSimulado(token, nonceEsperado, secreto, ahora = Date.now()) {
  const partes = typeof token === 'string' ? token.split('.') : [];
  if (partes.length !== 3) throw new Error('Token con formato inválido.');
  const [cabecera, cuerpo, firma] = partes;
  const esperada = Buffer.from(firmar(cabecera + '.' + cuerpo, secreto));
  const recibida = Buffer.from(firma);
  if (esperada.length !== recibida.length || !timingSafeEqual(esperada, recibida)) throw new Error('Firma inválida.');
  const claims = JSON.parse(Buffer.from(cuerpo, 'base64url').toString('utf8'));
  const segundos = Math.floor(ahora / 1000);
  if (claims.iss !== EMISOR || claims.tid !== TENANT_SIMULADO) throw new Error('Emisor o inquilino no autorizado.');
  if (claims.aud !== CLIENTE_SIMULADO) throw new Error('El token no es para esta aplicación.');
  if (claims.nonce !== nonceEsperado) throw new Error('Nonce inválido.');
  if (claims.exp <= segundos || claims.nbf > segundos + 60) throw new Error('Token vencido.');
  const rol = (claims.roles ?? []).map((appRole) => ROL_POR_APP_ROLE[appRole]).find(Boolean);
  if (!rol) throw new Error('La cuenta no tiene un rol de AquaChile asignado.');
  return { email: String(claims.preferred_username).toLowerCase(), rol, claims };
}
