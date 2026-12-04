// Prepara el archivo .env de una instalación nueva sin borrar valores existentes:
// copia .env.example y genera una clave JWT_SECRET aleatoria propia de este equipo.
// Uso: npm run configurar
import { randomBytes } from 'node:crypto';
import { existsSync, readFileSync, writeFileSync } from 'node:fs';

const ARCHIVO = '.env';
let contenido = existsSync(ARCHIVO) ? readFileSync(ARCHIVO, 'utf8') : readFileSync('.env.example', 'utf8');
const creado = !existsSync(ARCHIVO);

if (/^JWT_SECRET=.{32,}$/m.test(contenido)) {
  console.log('JWT_SECRET ya está configurado. No se modificó.');
} else {
  const linea = `JWT_SECRET=${randomBytes(48).toString('hex')}`;
  contenido = /^#?\s*JWT_SECRET=.*$/m.test(contenido)
    ? contenido.replace(/^#?\s*JWT_SECRET=.*$/m, linea)
    : contenido.trimEnd() + '\n' + linea + '\n';
  console.log('Se generó una clave JWT_SECRET aleatoria. Las sesiones se mantienen al reiniciar el servidor.');
}
writeFileSync(ARCHIVO, contenido, { mode: 0o600 });
console.log(creado ? 'Se creó .env a partir de .env.example.' : 'Se actualizó .env.');
console.log('\nSiguientes pasos:\n  npm run build\n  npm run usuario:crear     (primera cuenta de analista)\n  npm start');
