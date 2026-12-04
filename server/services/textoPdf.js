// Extrae el texto de un PDF usando solo Node.js (zlib), sin servicios externos.
// Cubre los PDF habituales de un CV: texto con fuentes estándar (WinAnsi) y fuentes
// incrustadas con tabla ToUnicode (Word, Google Docs, navegadores). Un PDF escaneado
// (solo imágenes) no tiene texto y devuelve una cadena vacía.
import { inflateSync } from 'node:zlib';

const MAX_TEXTO = 20000;

function ascii85(datos) {
  const texto = datos.toString('latin1').replace(/\s/g, '').replace(/^<~/, '').replace(/~>.*$/, '');
  const salida = [];
  let grupo = [];
  const volcar = (n) => {
    while (grupo.length < 5) grupo.push(84);
    let valor = 0;
    for (const c of grupo) valor = valor * 85 + c;
    const bytes = [(valor >>> 24) & 255, (valor >>> 16) & 255, (valor >>> 8) & 255, valor & 255];
    salida.push(...bytes.slice(0, n));
    grupo = [];
  };
  for (const caracter of texto) {
    if (caracter === 'z' && !grupo.length) { salida.push(0, 0, 0, 0); continue; }
    const codigo = caracter.charCodeAt(0) - 33;
    if (codigo < 0 || codigo > 84) continue;
    grupo.push(codigo);
    if (grupo.length === 5) volcar(4);
  }
  if (grupo.length) volcar(grupo.length - 1);
  return Buffer.from(salida);
}

function decodificarStream(diccionario, datos) {
  const filtros = (diccionario.match(/\/Filter\s*(\[[^\]]*\]|\/\w+)/)?.[1] ?? '').match(/\/\w+/g) ?? [];
  let resultado = datos;
  for (const filtro of filtros) {
    if (filtro === '/FlateDecode' || filtro === '/Fl') resultado = inflateSync(resultado);
    else if (filtro === '/ASCII85Decode' || filtro === '/A85') resultado = ascii85(resultado);
    else if (filtro === '/ASCIIHexDecode' || filtro === '/AHx') {
      resultado = Buffer.from(resultado.toString('latin1').replace(/[^0-9a-f]/gi, ''), 'hex');
    } else return null; // Imágenes u otros filtros: no contienen texto legible
  }
  return resultado;
}

// Lee todos los objetos "N 0 obj ... endobj", incluidos los guardados en /ObjStm
function leerObjetos(pdf) {
  const texto = pdf.toString('latin1');
  const objetos = new Map();
  const patron = /(\d+)\s+\d+\s+obj\b/g;
  let encontrado;
  while ((encontrado = patron.exec(texto))) {
    const inicio = encontrado.index + encontrado[0].length;
    const fin = texto.indexOf('endobj', inicio);
    if (fin < 0) break;
    const cuerpo = texto.slice(inicio, fin);
    const posStream = cuerpo.search(/stream\r?\n/);
    const objeto = { diccionario: posStream >= 0 ? cuerpo.slice(0, posStream) : cuerpo, stream: null };
    if (posStream >= 0) {
      const desde = inicio + posStream + cuerpo.slice(posStream).match(/stream\r?\n/)[0].length;
      const hasta = texto.indexOf('endstream', desde);
      try {
        objeto.stream = decodificarStream(objeto.diccionario, pdf.subarray(desde, hasta).subarray(0, undefined));
      } catch {
        objeto.stream = null;
      }
    }
    objetos.set(Number(encontrado[1]), objeto);
    patron.lastIndex = fin;
  }
  for (const objeto of [...objetos.values()]) {
    if (!/\/Type\s*\/ObjStm/.test(objeto.diccionario) || !objeto.stream) continue;
    const cantidad = Number(objeto.diccionario.match(/\/N\s+(\d+)/)?.[1] ?? 0);
    const primero = Number(objeto.diccionario.match(/\/First\s+(\d+)/)?.[1] ?? 0);
    const contenido = objeto.stream.toString('latin1');
    const indice = contenido.slice(0, primero).trim().split(/\s+/).map(Number);
    for (let i = 0; i < cantidad; i++) {
      const desde = primero + indice[i * 2 + 1];
      const hasta = i + 1 < cantidad ? primero + indice[i * 2 + 3] : contenido.length;
      if (!objetos.has(indice[i * 2])) {
        objetos.set(indice[i * 2], { diccionario: contenido.slice(desde, hasta), stream: null });
      }
    }
  }
  return objetos;
}

const referencia = (texto, clave) => Number(texto.match(new RegExp('/' + clave + '\\s+(\\d+)\\s+\\d+\\s+R'))?.[1]);

function hexATexto(hex, bytes = 2) {
  let texto = '';
  for (let i = 0; i + bytes * 2 <= hex.length; i += bytes * 2) texto += String.fromCodePoint(parseInt(hex.slice(i, i + bytes * 2), 16));
  return texto;
}

// Tabla ToUnicode: convierte códigos de la fuente en caracteres reales
function leerCMap(texto) {
  const mapa = new Map();
  let bytes = 1;
  const espacio = texto.match(/begincodespacerange\s*<([0-9a-f]+)>/i);
  if (espacio) bytes = espacio[1].length / 2;
  for (const bloque of texto.matchAll(/beginbfchar([\s\S]*?)endbfchar/g)) {
    for (const [, codigo, destino] of bloque[1].matchAll(/<([0-9a-f]+)>\s*<([0-9a-f]*)>/gi)) {
      mapa.set(parseInt(codigo, 16), hexATexto(destino));
    }
  }
  for (const bloque of texto.matchAll(/beginbfrange([\s\S]*?)endbfrange/g)) {
    for (const [, desde, hasta, destino] of bloque[1].matchAll(/<([0-9a-f]+)>\s*<([0-9a-f]+)>\s*(<[0-9a-f]*>|\[[^\]]*\])/gi)) {
      const inicio = parseInt(desde, 16);
      const fin = parseInt(hasta, 16);
      if (fin - inicio > 65535) continue;
      if (destino.startsWith('[')) {
        const lista = [...destino.matchAll(/<([0-9a-f]*)>/gi)].map((m) => hexATexto(m[1]));
        lista.forEach((valor, i) => mapa.set(inicio + i, valor));
      } else {
        const base = destino.slice(1, -1);
        const primero = parseInt(base.slice(-4) || '0', 16);
        const prefijo = hexATexto(base.slice(0, -4));
        for (let codigo = inicio; codigo <= fin; codigo++) mapa.set(codigo, prefijo + String.fromCodePoint(primero + codigo - inicio));
      }
    }
  }
  return { mapa, bytes };
}

function fuentesDePagina(pagina, objetos) {
  let recursos = pagina.diccionario;
  const idRecursos = referencia(recursos, 'Resources');
  if (idRecursos) recursos = objetos.get(idRecursos)?.diccionario ?? '';
  let fuentes = recursos.match(/\/Font\s*<<([\s\S]*?)>>/)?.[1];
  const idFuentes = referencia(recursos, 'Font');
  if (!fuentes && idFuentes) fuentes = objetos.get(idFuentes)?.diccionario;
  const resultado = new Map();
  for (const [, nombre, id] of (fuentes ?? '').matchAll(/\/([^\s/<>[\]()]+)\s+(\d+)\s+\d+\s+R/g)) {
    const fuente = objetos.get(Number(id));
    if (!fuente) continue;
    const idCMap = referencia(fuente.diccionario, 'ToUnicode');
    const cmap = idCMap && objetos.get(idCMap)?.stream ? leerCMap(objetos.get(idCMap).stream.toString('latin1')) : null;
    const multiByte = /\/Subtype\s*\/Type0/.test(fuente.diccionario);
    resultado.set(nombre, { cmap, bytes: cmap?.bytes ?? (multiByte ? 2 : 1) });
  }
  return resultado;
}

function decodificarCadena(bytes, fuente) {
  if (!fuente?.cmap) return Buffer.from(bytes).toString('latin1');
  let texto = '';
  for (let i = 0; i + fuente.bytes <= bytes.length; i += fuente.bytes) {
    let codigo = 0;
    for (let j = 0; j < fuente.bytes; j++) codigo = codigo * 256 + bytes[i + j];
    texto += fuente.cmap.mapa.get(codigo) ?? '';
  }
  return texto;
}

function leerLiteral(contenido, i) {
  const bytes = [];
  let profundidad = 1;
  for (i++; i < contenido.length && profundidad > 0; i++) {
    const c = contenido[i];
    if (c === '\\') {
      const siguiente = contenido[++i];
      const escapes = { n: 10, r: 13, t: 9, b: 8, f: 12 };
      if (siguiente in escapes) bytes.push(escapes[siguiente]);
      else if (/[0-7]/.test(siguiente)) {
        let octal = siguiente;
        while (octal.length < 3 && /[0-7]/.test(contenido[i + 1])) octal += contenido[++i];
        bytes.push(parseInt(octal, 8) & 255);
      } else if (siguiente !== '\n' && siguiente !== '\r') bytes.push(siguiente.charCodeAt(0) & 255);
    } else {
      if (c === '(') profundidad++;
      if (c === ')' && --profundidad === 0) break;
      bytes.push(c.charCodeAt(0) & 255);
    }
  }
  return { bytes, fin: i + 1 };
}

// Recorre los operadores de texto (Tf, Tj, TJ, ', ", Td, T*, ET) de un stream de contenido
function textoDeContenido(contenido, fuentes) {
  let resultado = '';
  let fuente = null;
  const pila = [];
  for (let i = 0; i < contenido.length;) {
    const c = contenido[i];
    if (c === '(') {
      const { bytes, fin } = leerLiteral(contenido, i);
      pila.push({ cadena: bytes });
      i = fin;
    } else if (c === '<' && contenido[i + 1] !== '<') {
      const fin = contenido.indexOf('>', i);
      pila.push({ cadena: [...Buffer.from(contenido.slice(i + 1, fin).replace(/\s/g, ''), 'hex')] });
      i = fin + 1;
    } else if (c === '[') { pila.push({ inicioArreglo: true }); i++; }
    else if (c === ']') {
      const partes = [];
      while (pila.length && !pila.at(-1).inicioArreglo) partes.unshift(pila.pop());
      pila.pop();
      pila.push({ arreglo: partes });
      i++;
    } else if (/[A-Za-z'"*]/.test(c)) {
      let fin = i;
      while (fin < contenido.length && /[A-Za-z'"*0-9]/.test(contenido[fin])) fin++;
      const operador = contenido.slice(i, fin);
      if (operador === 'Tf') fuente = fuentes.get(pila.at(-2)?.nombre) ?? null;
      else if (operador === 'Tj' || operador === "'" || operador === '"') {
        if (operador !== 'Tj') resultado += '\n';
        const cadena = pila.at(-1)?.cadena;
        if (cadena) resultado += decodificarCadena(cadena, fuente);
      } else if (operador === 'TJ') {
        for (const parte of pila.at(-1)?.arreglo ?? []) {
          if (parte.cadena) resultado += decodificarCadena(parte.cadena, fuente);
          else if (parte.numero < -200) resultado += ' ';
        }
      } else if (operador === 'Td' || operador === 'TD') {
        // Solo un desplazamiento vertical es un cambio de línea; uno horizontal separa palabras
        const vertical = Math.abs(pila.at(-1)?.numero ?? 0) > 0.01;
        resultado += vertical ? '\n' : (resultado.endsWith(' ') ? '' : ' ');
      } else if (operador === 'T*' || operador === 'ET') resultado += '\n';
      else if (operador === 'Tm') resultado += ' ';
      pila.length = 0;
      i = fin;
    } else if (c === '/') {
      let fin = i + 1;
      while (fin < contenido.length && !/[\s/<>[\]()]/.test(contenido[fin])) fin++;
      pila.push({ nombre: contenido.slice(i + 1, fin) });
      i = fin;
    } else if (/[-+.\d]/.test(c)) {
      let fin = i + 1;
      while (fin < contenido.length && /[.\d]/.test(contenido[fin])) fin++;
      pila.push({ numero: Number(contenido.slice(i, fin)) });
      i = fin;
    } else i++;
  }
  return resultado;
}

export function extraerTextoPdf(buffer) {
  try {
    const pdf = Buffer.from(buffer);
    if (!pdf.subarray(0, 8).toString('latin1').startsWith('%PDF-')) return '';
    const objetos = leerObjetos(pdf);
    let texto = '';
    for (const objeto of objetos.values()) {
      if (!/\/Type\s*\/Page\b(?!s)/.test(objeto.diccionario)) continue;
      const fuentes = fuentesDePagina(objeto, objetos);
      const contenidos = objeto.diccionario.match(/\/Contents\s*(\[[^\]]*\]|\d+\s+\d+\s+R)/)?.[1] ?? '';
      for (const [, id] of contenidos.matchAll(/(\d+)\s+\d+\s+R/g)) {
        const stream = objetos.get(Number(id))?.stream;
        if (stream) texto += textoDeContenido(stream.toString('latin1'), fuentes) + '\n';
      }
      if (texto.length > MAX_TEXTO) break;
    }
    return texto.replace(/[^\S\n]+/g, ' ').replace(/ *\n */g, '\n').replace(/\n{2,}/g, '\n').trim().slice(0, MAX_TEXTO);
  } catch {
    return '';
  }
}
