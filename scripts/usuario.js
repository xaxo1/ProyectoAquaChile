// Crea una cuenta interna o restablece su contraseña. La contraseña se pide sin mostrarla
// en pantalla y no queda en el historial de la terminal.
// Uso: npm run usuario:crear
//      npm run usuario:crear -- --nombre "Paula Herrera" --email paula@empresa.cl --rol analista
//      npm run usuario:restablecer -- --email paula@empresa.cl
import 'dotenv/config';
import bcrypt from 'bcryptjs';
import { cerrarDb, query } from '../server/db.js';
import { prepararDb } from '../server/db/preparar.js';
import { validarUsuario } from '../src/utils/validaciones.js';
import { crearTerminal } from './terminal.js';
import { exigirServidorDetenido } from './servidor-activo.js';

const args = process.argv.slice(2);
const opcion = (nombre) => {
  const i = args.indexOf('--' + nombre);
  return i >= 0 ? args[i + 1] : undefined;
};
const restablecer = args.includes('--restablecer');

const { preguntar, pedirPassword, cerrar } = crearTerminal();

await exigirServidorDetenido(restablecer ? 'npm run usuario:restablecer' : 'npm run usuario:crear');
try {
  await prepararDb();
  if (restablecer) {
    const email = (opcion('email') ?? await preguntar('Correo de la cuenta: ')).toLowerCase();
    const { rows: [usuario] } = await query('SELECT id, nombre FROM usuarios WHERE email = $1', [email]);
    if (!usuario) throw new Error(`No existe una cuenta con el correo ${email}.`);
    const hash = await bcrypt.hash(await pedirPassword(), 10);
    await query('UPDATE usuarios SET password_hash = $1 WHERE id = $2', [hash, usuario.id]);
    await query('DELETE FROM sesiones WHERE usuario_id = $1', [usuario.id]);
    console.log(`Contraseña actualizada para ${usuario.nombre}. Sus sesiones abiertas se cerraron.`);
  } else {
    const { rows: [{ total }] } = await query('SELECT COUNT(*)::int AS total FROM usuarios');
    const nombre = opcion('nombre') ?? await preguntar('Nombre completo: ');
    const email = (opcion('email') ?? await preguntar('Correo: ')).toLowerCase();
    const rol = opcion('rol') ?? (total ? await preguntar('Rol (analista/evaluador): ') : 'analista');
    if (!total && rol !== 'analista') throw new Error('La primera cuenta debe ser de analista para administrar el equipo.');
    const datos = { nombre, email, rol, password: 'Validar1' };
    const errores = validarUsuario(datos);
    if (Object.keys(errores).length) throw new Error(Object.values(errores).join(' '));
    const { rows: existe } = await query('SELECT 1 FROM usuarios WHERE email = $1', [email]);
    if (existe.length) throw new Error(`Ya existe una cuenta con ${email}. Usa npm run usuario:restablecer para cambiar su contraseña.`);
    const hash = await bcrypt.hash(await pedirPassword(), 10);
    const { rows: [nuevo] } = await query(
      `INSERT INTO usuarios (nombre, email, password_hash, rol) VALUES ($1, $2, $3, $4)
       ON CONFLICT (email) DO NOTHING RETURNING id`, [nombre.replace(/\s+/g, ' '), email, hash, rol]);
    if (!nuevo) throw new Error(`Ya existe una cuenta con ${email}. Usa npm run usuario:restablecer para cambiar su contraseña.`);
    console.log(`Cuenta de ${rol} creada para ${nombre} (${email}). Ya puede iniciar sesión en /login.`);
  }
} catch (error) {
  console.error('No se pudo completar:', error.message);
  process.exitCode = 1;
} finally {
  cerrar();
  await cerrarDb();
}
