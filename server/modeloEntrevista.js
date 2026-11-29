const temas = [
  {
    nombre: 'Seguridad y calidad',
    ejemplos: [
      'seguridad industrial higiene inocuidad control de calidad procedimiento seguro riesgos prevención auditoría',
      'incidente accidente protocolo protección emergencia riesgo planta control trazabilidad normas seguridad',
    ],
    pregunta: 'Cuéntame sobre una ocasión en que detectaste un riesgo o una desviación. ¿Cómo la verificaste y qué medidas tomaste?',
  },
  {
    nombre: 'Mantenimiento técnico',
    ejemplos: [
      'mantenimiento equipos preventivo reparación falla diagnóstico eléctrico mecánico herramienta máquina inspeccionar',
      'calibración equipo motor bombas inspección mantenimiento técnico falla avería reparar',
    ],
    pregunta: 'Describe un equipo que dejó de funcionar. ¿Qué comprobaste primero y cómo verificaste que volvió a operar correctamente?',
  },
  {
    nombre: 'Análisis de información',
    ejemplos: [
      'analista datos indicadores presupuesto desviaciones planillas sql reportes análisis gestión métricas',
      'modelar datos estadística reportes tablero métricas tendencias análisis calidad información resultados',
    ],
    pregunta: 'Describe un indicador que cambió de forma inesperada. ¿Qué datos revisaste y cómo explicaste el resultado?',
  },
  {
    nombre: 'Coordinación de equipos',
    ejemplos: [
      'supervisor liderazgo equipo turnos relevos comunicación coordinación personas conflictos supervisar',
      'liderar organizar coordinar turnos capacitar delegar trabajo equipo comunicación colaboración',
    ],
    pregunta: 'Relata una ocasión en que coordinaste un equipo con prioridades distintas. ¿Cómo acordaste responsabilidades y diste seguimiento?',
  },
  {
    nombre: 'Operación y producción',
    ejemplos: [
      'operario planta producción operación proceso línea registros materia prima control proceso stock',
      'producción operar planta turno inventario rendimiento procesos cadena operación registro insumos',
    ],
    pregunta: 'Describe una variación inesperada durante un proceso de producción. ¿Qué registraste y cómo coordinaste la respuesta?',
  },
];

const palabras = (texto) => texto.toLowerCase().normalize('NFD')
  .replace(/\p{M}/gu, '').match(/[a-z]{4,}/g) ?? [];

function frecuencias(tokens) {
  const conteo = new Map();
  for (const palabra of tokens) conteo.set(palabra, (conteo.get(palabra) ?? 0) + 1);
  return conteo;
}

const corpus = temas.flatMap(({ ejemplos }) => ejemplos.map((texto) => new Set(palabras(texto))));
const idf = new Map();
for (const vocabulario of corpus) {
  for (const palabra of vocabulario) idf.set(palabra, (idf.get(palabra) ?? 0) + 1);
}
for (const [palabra, documentos] of idf) idf.set(palabra, Math.log((1 + corpus.length) / (1 + documentos)) + 1);

function vector(texto) {
  return new Map([...frecuencias(palabras(texto))]
    .filter(([palabra]) => idf.has(palabra))
    .map(([palabra, frecuencia]) => [palabra, (1 + Math.log(frecuencia)) * idf.get(palabra)]));
}

const magnitud = (v) => Math.hypot(...v.values());
const modelo = temas.map(({ nombre, ejemplos, pregunta }) => {
  const centroide = vector(ejemplos.join(' '));
  return { nombre, pregunta, centroide, magnitud: magnitud(centroide) };
});

export const DESCRIPCION_MODELO = {
  modelo: 'Similitud TF-IDF con perfiles de competencia',
  criterio: 'Compara el cargo, su descripción, las funciones y los requisitos con ejemplos de competencias.',
  limitacion: 'El vocabulario de entrenamiento es acotado y puede omitir temas o sinónimos. El analista debe revisar cada pregunta antes de usarla.',
};

export function sugerirPreguntas(oferta) {
  const entrada = vector([oferta.cargo, oferta.descripcion, oferta.funciones, oferta.requisitos].join(' '));
  const norma = magnitud(entrada);
  const orden = modelo.map(({ nombre, pregunta, centroide, magnitud }) => {
    const coincidencias = [...entrada]
      .filter(([palabra]) => centroide.has(palabra))
      .map(([palabra, peso]) => [palabra, peso * centroide.get(palabra)])
      .sort((a, b) => b[1] - a[1]);
    const producto = coincidencias.reduce((suma, [, peso]) => suma + peso, 0);
    return {
      tema: nombre, pregunta, terminos: coincidencias.slice(0, 5).map(([palabra]) => palabra),
      similitud: norma ? producto / (norma * magnitud) : 0,
    };
  });
  const sugerencias = orden.filter(({ similitud }) => similitud > 0)
    .sort((a, b) => b.similitud - a.similitud).slice(0, 3);
  if (sugerencias.length) return sugerencias;
  return [{ tema: 'Experiencia en el cargo', terminos: [], similitud: 0,
    pregunta: 'Describe una tarea relacionada con este cargo. ¿Qué objetivo tenías, qué hiciste y cómo comprobaste el resultado?' }];
}
