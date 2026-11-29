import 'dotenv/config';
import app from './app.js';
import { cerrarDb } from './db.js';
import { cargarDemo, prepararDb } from './db/preparar.js';
import { validarConfiguracionSesion } from './middleware/auth.js';
import { crearServiciosExternos } from './services/comunicaciones.js';
import { iniciarProcesador } from './services/outbox.js';
import { manejadoresDeIntegraciones } from './services/integraciones.js';

try {
  validarConfiguracionSesion();
  if (process.env.NODE_ENV === 'production' && !process.env.DATABASE_URL) {
    throw new Error('Configura DATABASE_URL para usar PostgreSQL en producción.');
  }
  await prepararDb();
  if (process.argv.includes('--demo') && !process.env.DATABASE_URL) await cargarDemo();

  const puerto = Number(process.env.PORT || 3001);
  const host = process.env.HOST || (process.env.NODE_ENV === 'production' ? '0.0.0.0' : '127.0.0.1');
  const detenerProcesador = iniciarProcesador(manejadoresDeIntegraciones(crearServiciosExternos()));
  const server = app.listen(puerto, host, () => console.log(`AquaChile en http://${host}:${server.address().port}`));
  for (const evento of ['SIGINT', 'SIGTERM']) {
    process.once(evento, () => server.close(async () => {
      await detenerProcesador();
      await cerrarDb();
    }));
  }
} catch (error) {
  console.error('No se pudo iniciar AquaChile:', error.message);
  await cerrarDb();
  process.exitCode = 1;
}
