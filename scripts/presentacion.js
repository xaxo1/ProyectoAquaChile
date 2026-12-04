// Carga los datos para la presentación en la base configurada (local o Supabase):
// cuentas del equipo, 12 candidatos con solicitudes en todas las etapas, evaluaciones y ofertas.
// Uso: npm run datos:presentacion
//      npm run datos:presentacion -- --email-analista otra.cuenta@gmail.com
// No borra ni modifica datos existentes y se puede ejecutar más de una vez sin duplicar.
import 'dotenv/config';
import { cerrarDb } from '../server/db.js';
import { cargarPresentacion, prepararDb } from '../server/db/preparar.js';
import * as datos from '../server/db/datosPrueba.js';
import { crearTerminal } from './terminal.js';
import { exigirServidorDetenido } from './servidor-activo.js';

const i = process.argv.indexOf('--email-analista');
const emailAnalista = i > 0 ? process.argv[i + 1] : datos.EMAIL_ANALISTA_PRESENTACION;
const terminal = crearTerminal();

await exigirServidorDetenido('npm run datos:presentacion');
try {
  console.log(`Base: ${process.env.DATABASE_URL ? 'PostgreSQL externo (DATABASE_URL)' : 'local en ' + (process.env.DB_LOCAL_DIR || './.data/postgresql')}`);
  console.log('Cuentas de la presentación: ' + [emailAnalista, ...datos.usuarios.slice(1).map((u) => u.email)].join(', '));
  console.log('Las cuentas nuevas usarán la contraseña que escribas ahora. Las que ya existen conservan la suya.');
  const password = await terminal.pedirPassword('Contraseña para las cuentas nuevas: ');
  await prepararDb();
  const r = await cargarPresentacion({ password, emailAnalista });
  console.log(r.cuentasNuevas.length ? 'Cuentas creadas: ' + r.cuentasNuevas.join(', ') : 'Las cuentas ya existían.');
  console.log(r.casos ? 'Se cargaron 12 candidatos con solicitudes en todas las etapas y 7 evaluaciones.' : 'Los casos de presentación ya estaban cargados.');
  console.log(r.ofertas ? `Se agregaron ${r.ofertas} ofertas (incluida "Supervisor de producción" para el CV de Armando).` : 'Las ofertas ya existían.');
} catch (error) {
  console.error('No se pudieron cargar los datos:', error.message);
  process.exitCode = 1;
} finally {
  terminal.cerrar();
  await cerrarDb();
}
