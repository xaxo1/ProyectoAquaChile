import 'dotenv/config';
import { randomBytes, randomUUID } from 'node:crypto';
import jwt from 'jsonwebtoken';
import { query } from '../db.js';

export const NOMBRE_COOKIE = 'aquachile_sesion';
const DURACION = 8 * 60 * 60;
const EMISOR = 'aquachile';
const secreto = process.env.JWT_SECRET || randomBytes(32).toString('hex');

export function validarConfiguracionSesion() {
  if (process.env.NODE_ENV === 'production' && (process.env.JWT_SECRET?.length ?? 0) < 32) {
    throw new Error('JWT_SECRET debe tener al menos 32 caracteres en producción.');
  }
}

export const opcionesCookie = {
  httpOnly: true,
  sameSite: 'strict',
  secure: process.env.NODE_ENV === 'production',
  path: '/api',
};

export async function iniciarSesion(usuario) {
  const id = randomUUID();
  const expira = new Date(Date.now() + DURACION * 1000);
  await query(
    'WITH vencidas AS (DELETE FROM sesiones WHERE expira <= NOW()) INSERT INTO sesiones (id, usuario_id, expira) VALUES ($1, $2, $3)',
    [id, usuario.id, expira]
  );
  return {
    token: jwt.sign({}, secreto, { subject: String(usuario.id), jwtid: id, issuer: EMISOR,
      audience: EMISOR, algorithm: 'HS256', expiresIn: DURACION }),
    maxAge: DURACION * 1000,
  };
}

export function leerToken(req) {
  const cookies = (req.headers.cookie ?? '').split(';').map((cookie) => cookie.trim());
  const prefijo = NOMBRE_COOKIE + '=';
  const token = cookies.find((cookie) => cookie.startsWith(prefijo))?.slice(prefijo.length);
  if (!token) return null;
  try {
    return jwt.verify(token, secreto, { algorithms: ['HS256'], issuer: EMISOR, audience: EMISOR });
  } catch {
    return null;
  }
}

export async function verificarToken(req, res, next) {
  const token = leerToken(req);
  if (!token) return res.status(401).json({ error: 'Debes iniciar sesión.' });
  const { rows: [usuario] } = await query(
    `SELECT u.id, u.nombre, u.email, u.rol FROM sesiones s
       JOIN usuarios u ON s.usuario_id = u.id
       WHERE s.id = $1 AND u.id = $2 AND s.expira > NOW()`,
    [token.jti, token.sub]
  );
  if (!usuario) return res.status(401).json({ error: 'Tu sesión expiró. Vuelve a iniciar sesión.' });
  req.usuario = usuario;
  next();
}

export function soloRol(...roles) {
  return (req, res, next) => {
    if (!roles.includes(req.usuario?.rol)) {
      return res.status(403).json({ error: 'No tienes permiso para realizar esta acción.' });
    }
    next();
  };
}

export function verificarOrigen(req, res, next) {
  if (['GET', 'HEAD', 'OPTIONS'].includes(req.method)) return next();
  const origen = req.get('origin');
  const esperado = process.env.APP_ORIGIN || req.protocol + '://' + req.get('host');
  if (req.get('sec-fetch-site') === 'cross-site' || (origen && origen !== esperado)) {
    return res.status(403).json({ error: 'Origen de la solicitud no autorizado.' });
  }
  next();
}
