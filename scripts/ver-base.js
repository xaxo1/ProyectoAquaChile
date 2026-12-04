// Muestra el contenido de la base de datos para la demostración: tablas, columnas,
// cantidad de registros y los últimos registros de cada tabla.
// Uso: npm run db:ver            (todas las tablas)
//      npm run db:ver -- ofertas (solo una tabla)
// Oculta los hashes de contraseña y muestra los archivos (CV) solo como tamaño.
import 'dotenv/config';
import { cerrarDb, query } from '../server/db.js';
import { exigirServidorDetenido } from './servidor-activo.js';

const filtro = process.argv[2];
const LIMITE = 5;

await exigirServidorDetenido('npm run db:ver');

const valor = (columna, dato) => {
  if (dato === null || dato === undefined) return '—';
  if (columna === 'password_hash') return '[hash bcrypt oculto]';
  if (dato instanceof Uint8Array || Buffer.isBuffer(dato)) return `[archivo de ${dato.length} bytes]`;
  if (dato instanceof Date) return dato.toISOString().slice(0, 16).replace('T', ' ');
  const texto = typeof dato === 'object' ? JSON.stringify(dato) : String(dato);
  return texto.length > 40 ? texto.slice(0, 37) + '…' : texto;
};

try {
  const origen = process.env.DATABASE_URL ? 'PostgreSQL externo (DATABASE_URL)' : 'PostgreSQL embebido en ' +
    (process.env.DB_LOCAL_DIR || './.data/postgresql');
  console.log(`\nBase de datos AquaChile · ${origen}\n`);
  const { rows: tablas } = await query(`SELECT table_name AS tabla FROM information_schema.tables
    WHERE table_schema = current_schema() AND table_type = 'BASE TABLE' ORDER BY table_name`);
  const elegidas = tablas.filter(({ tabla }) => !filtro || tabla === filtro);
  if (!elegidas.length) console.log(filtro ? `No existe la tabla "${filtro}".` : 'La base no tiene tablas. Ejecuta npm run db:init.');

  const resumen = [];
  for (const { tabla } of elegidas) {
    const { rows: [{ total }] } = await query(`SELECT COUNT(*)::int AS total FROM "${tabla}"`);
    resumen.push({ tabla, registros: total });
    if (!filtro && elegidas.length > 1) continue;
    const { rows: columnas } = await query(`SELECT column_name AS nombre, data_type AS tipo
      FROM information_schema.columns WHERE table_schema = current_schema() AND table_name = $1
      ORDER BY ordinal_position`, [tabla]);
    console.log(`Tabla ${tabla} · ${total} registros`);
    console.table(columnas);
    const orden = columnas.some((c) => c.nombre === 'id') ? 'ORDER BY id DESC' : '';
    const { rows } = await query(`SELECT * FROM "${tabla}" ${orden} LIMIT ${LIMITE}`);
    console.log(`Últimos ${Math.min(LIMITE, rows.length)} registros:`);
    console.table(rows.map((fila) => Object.fromEntries(Object.entries(fila).map(([c, d]) => [c, valor(c, d)]))));
  }

  if (!filtro) {
    console.table(resumen);
    console.log('Para ver columnas y registros de una tabla: npm run db:ver -- <tabla>   (ej: npm run db:ver -- ofertas)\n');
  }
} finally {
  await cerrarDb();
}
