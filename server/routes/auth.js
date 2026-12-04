import { Router } from 'express';
import bcrypt from 'bcryptjs';
import { query } from '../db.js';
import { iniciarSesion, leerToken, NOMBRE_COOKIE, opcionesCookie, verificarToken } from '../middleware/auth.js';
import { tieneErrores, validarCambioPassword, validarLogin } from '../../src/utils/validaciones.js';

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
