// Preguntas en la terminal; las contraseñas se escriben sin mostrarse en pantalla.
import readline from 'node:readline';
import { errorPassword } from '../src/utils/validaciones.js';

export function crearTerminal() {
  const entrada = readline.createInterface({ input: process.stdin, output: process.stdout, terminal: process.stdin.isTTY });
  const lineas = entrada[Symbol.asyncIterator]();
  const preguntar = async (texto, oculto = false) => {
    process.stdout.write(texto);
    const escribir = entrada._writeToOutput;
    if (oculto && process.stdin.isTTY) entrada._writeToOutput = () => {};
    const { value, done } = await lineas.next();
    entrada._writeToOutput = escribir;
    if (oculto && process.stdin.isTTY) process.stdout.write('\n');
    if (done) throw new Error('Se canceló la entrada de datos.');
    return value.trim();
  };
  const pedirPassword = async (texto = 'Contraseña (mín. 8, letras y números): ') => {
    for (;;) {
      const password = await preguntar(texto, true);
      const error = errorPassword(password);
      if (error) { console.log('  ' + error); continue; }
      if (await preguntar('Repite la contraseña: ', true) === password) return password;
      console.log('  Las contraseñas no coinciden.');
    }
  };
  return { preguntar, pedirPassword, cerrar: () => entrada.close() };
}
