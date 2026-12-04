import { cerrarDb } from '../db.js';
import { cargarDemo, prepararDb } from './preparar.js';

try {
  await prepararDb();
  if (process.argv.includes('--demo')) await cargarDemo();
  console.log('Base de datos preparada.');
} catch (error) {
  console.error('Error al preparar la base de datos:', error.message);
  process.exitCode = 1;
} finally {
  await cerrarDb();
}
