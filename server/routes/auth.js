import { Router } from 'express';
import { randomBytes, randomUUID } from 'node:crypto';
import bcrypt from 'bcryptjs';
import { query } from '../db.js';
import { iniciarSesion, leerToken, NOMBRE_COOKIE, opcionesCookie, verificarToken } from '../middleware/auth.js';
import { REGEX_EMAIL, tieneErrores, validarCambioPassword, validarLogin } from '../../src/utils/validaciones.js';
import {
  emitirTokenSimulado, entraSimuladoDisponible, TENANT_SIMULADO, validarTokenSimulado,
} from '../services/entraSimulado.js';

const router = Router();
const hashFicticio = bcrypt.hashSync('contraseña sin cuenta', 10);

router.post('/login', async (req, res) => {
  const errores = validarLogin(req.body ?? {});
  if (tieneErrores(errores)) return res.status(400).json({ error: 'Datos incompletos.', errores });
  const email = req.body.email.trim().toLowerCase();
  const { rows: [usuario] } = await query('SELECT * FROM usuarios WHERE email = $1', [email]);
  const valida = await bcrypt.compare(req.body.password, usuario?.password_hash ?? hashFicticio);
  if (!usuario || !valida) return res.status(401).json({ error: 'Correo o contraseña incorrectos.' });

  const { password_hash, ...datos } = usuario;
  const { token, maxAge } = await iniciarSesion(datos);
  res.cookie(NOMBRE_COOKIE, token, { ...opcionesCookie, maxAge }).json({ usuario: datos });
});

// ---- Acceso corporativo simulado (Microsoft Entra ID) ----
// Clave propia del "proveedor de identidad" simulado; en la migración se reemplaza por las claves públicas de Entra ID
const secretoProveedor = randomBytes(32);

router.get('/corporativo', (req, res) => {
  res.json({ disponible: entraSimuladoDisponible(), proveedor: 'Microsoft Entra ID (simulación)', inquilino: TENANT_SIMULADO });
});

// POST /api/auth/corporativo: el directorio simulado autentica la cuenta corporativa, emite un ID token
// OpenID Connect y el backend lo valida (emisor, audiencia, inquilino, nonce, vigencia y App Role) antes de abrir sesión.
router.post('/corporativo', async (req, res) => {
  if (!entraSimuladoDisponible()) return res.status(404).json({ error: 'El acceso corporativo no está habilitado.' });
  const email = typeof req.body?.email === 'string' ? req.body.email.trim().toLowerCase() : '';
  if (!REGEX_EMAIL.test(email) || email.length > 120) {
    return res.status(400).json({ error: 'Ingresa tu correo corporativo.', errores: { email: 'El correo no tiene un formato válido.' } });
  }
  const { rows: [cuenta] } = await query('SELECT * FROM usuarios WHERE email = $1', [email]);
  if (!cuenta) return res.status(401).json({ error: 'La cuenta no existe en el directorio corporativo de AquaChile.' });

  const nonce = randomUUID();
  const idToken = emitirTokenSimulado(cuenta, nonce, secretoProveedor);
  let identidad;
  try {
    identidad = validarTokenSimulado(idToken, nonce, secretoProveedor);
  } catch (error) {
    return res.status(401).json({ error: error.message });
  }
  const { password_hash, ...datos } = cuenta;
  const usuario = { ...datos, rol: identidad.rol };
  const { token, maxAge } = await iniciarSesion(usuario);
  const { iss, tid, aud, roles, preferred_username, exp } = identidad.claims;
  res.cookie(NOMBRE_COOKIE, token, { ...opcionesCookie, maxAge })
    .json({ usuario, proveedor: 'Microsoft Entra ID (simulación)', reclamaciones: { iss, tid, aud, roles, preferred_username, exp } });
});

router.get('/perfil', verificarToken, (req, res) => res.json(req.usuario));

// PUT /api/auth/password: cambia la contraseña propia y cierra las demás sesiones abiertas
router.put('/password', verificarToken, async (req, res) => {
  const datos = req.body ?? {};
  const errores = validarCambioPassword(datos);
  if (tieneErrores(errores)) return res.status(400).json({ error: 'Revisa los datos.', errores });
  const { rows: [{ password_hash }] } = await query('SELECT password_hash FROM usuarios WHERE id = $1', [req.usuario.id]);
  if (!await bcrypt.compare(datos.actual, password_hash)) {
    return res.status(400).json({ error: 'La contraseña actual no es correcta.', errores: { actual: 'La contraseña actual no es correcta.' } });
  }
  await query('UPDATE usuarios SET password_hash = $1 WHERE id = $2', [await bcrypt.hash(datos.nueva, 10), req.usuario.id]);
  await query('DELETE FROM sesiones WHERE usuario_id = $1 AND id <> $2', [req.usuario.id, leerToken(req).jti]);
  res.status(204).end();
});

router.post('/logout', async (req, res) => {
  const token = leerToken(req);
  if (token) await query('DELETE FROM sesiones WHERE id = $1', [token.jti]);
  res.clearCookie(NOMBRE_COOKIE, opcionesCookie).status(204).end();
});

export default router;
