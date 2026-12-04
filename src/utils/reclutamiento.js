import { FAMILIAS_CARGO } from '../data/catalogos.js';
import { validarCandidato } from './validaciones.js';

export const MODALIDADES = ['Presencial', 'Híbrida', 'Remota'];
// 4 MB: Vercel acepta peticiones de hasta 4,5 MB en total (archivo + formulario).
export const MAX_CV_BYTES = 4 * 1024 * 1024;

export const CAMPOS_OFERTA = [
  { campo: 'cargo', etiqueta: 'Cargo', limite: 100 },
  { campo: 'familiaCargo', etiqueta: 'Categoría', opciones: FAMILIAS_CARGO },
  { campo: 'ubicacion', etiqueta: 'Ubicación', limite: 60 },
  { campo: 'modalidad', etiqueta: 'Modalidad', opciones: MODALIDADES },
  { campo: 'cupos', etiqueta: 'Cupos', tipo: 'number' },
  { campo: 'sueldo', etiqueta: 'Sueldo o rango salarial', limite: 120 },
  { campo: 'descripcion', etiqueta: 'Descripción', limite: 3000, multilinea: true },
  { campo: 'funciones', etiqueta: 'Funciones principales', limite: 3000, multilinea: true },
  { campo: 'requisitos', etiqueta: 'Requisitos', limite: 3000, multilinea: true },
  { campo: 'beneficios', etiqueta: 'Beneficios', limite: 3000, multilinea: true },
];

export function validarOferta(datos) {
  const errores = {};
  for (const { campo, opciones, limite } of CAMPOS_OFERTA) {
    const valor = datos[campo];
    if (campo === 'cupos') {
      if (!/^\d{1,3}$/.test(String(valor)) || Number(valor) < 1) errores[campo] = 'Ingresa entre 1 y 999 cupos.';
    } else if (opciones) {
      if (!opciones.includes(valor)) errores[campo] = 'Selecciona una opción válida.';
    } else if (typeof valor !== 'string' || !valor.trim() || valor.trim().length > limite) {
      errores[campo] = `Completa este campo con un máximo de ${limite} caracteres.`;
    }
  }
  return errores;
}

export function validarPostulante(datos) {
  const { nombre, email, telefono } = validarCandidato(datos);
  return Object.fromEntries(Object.entries({ nombre, email, telefono }).filter(([, error]) => error));
}

export function validarCv(archivo) {
  if (!archivo) return 'Adjunta tu CV en PDF.';
  if (archivo.size < 1 || archivo.size > MAX_CV_BYTES) return 'El archivo debe pesar entre 1 byte y 4 MB.';
  const nombre = archivo.originalname ?? archivo.name;
  const tipo = archivo.mimetype ?? archivo.type;
  if (!/\.pdf$/i.test(nombre) || (tipo && tipo !== 'application/pdf')) return 'El CV debe ser un archivo PDF.';
  return '';
}
