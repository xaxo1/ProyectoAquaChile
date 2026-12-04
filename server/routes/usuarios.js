import { Router } from 'express';
import bcrypt from 'bcryptjs';
import { query } from '../db.js';
import { soloRol } from '../middleware/auth.js';
import { tieneErrores, validarUsuario } from '../../src/utils/validaciones.js';

const router = Router();

// GET /api/usuarios/evaluadores: lista para asignar responsables
router.get('/evaluadores', async (req, res) => {
  const { rows } = await query(
    "SELECT id, nombre, email, rol FROM usuarios WHERE rol = 'evaluador' ORDER BY nombre"
  );
  res.json(rows);
});

// GET /api/usuarios: cuentas internas del equipo (solo analistas)
router.get('/', soloRol('analista'), async (req, res) => {
  const { rows } = await query('SELECT id, nombre, email, rol FROM usuarios ORDER BY rol, nombre');
  res.json(rows);
});

// POST /api/usuarios: crea una cuenta interna con contraseña inicial (solo analistas)
router.post('/', soloRol('analista'), async (req, res) => {
  const datos = req.body ?? {};
  const errores = validarUsuario(datos);
  if (tieneErrores(errores)) return res.status(400).json({ error: 'Revisa los datos de la cuenta.', errores });
  const email = datos.email.trim().toLowerCase();
  const hash = await bcrypt.hash(datos.password, 10);
  const { rows: [usuario] } = await query(
    `INSERT INTO usuarios (nombre, email, password_hash, rol) VALUES ($1, $2, $3, $4)
     ON CONFLICT (email) DO NOTHING RETURNING id, nombre, email, rol`,
    [datos.nombre.trim().replace(/\s+/g, ' '), email, hash, datos.rol]
  );
  if (!usuario) {
    return res.status(409).json({ error: 'Ya existe una cuenta con ese correo.', errores: { email: 'Ya existe una cuenta con ese correo.' } });
  }
  res.status(201).json(usuario);
});

export default router;
