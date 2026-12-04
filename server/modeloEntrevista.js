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

// ---------------------------------------------------------------------------
// Preguntas a partir del CV del postulante en relación con la oferta
// ---------------------------------------------------------------------------

const VACIAS = new Set(('para como este esta estos estas entre sobre desde hasta tiene tener sus otros otras ' +
  'cada donde cuando durante todo todos toda todas puede pueden debe deben será sera más mas también tambien ' +
  'experiencia cargo trabajo empresa aquachile deseable excluyente años anos manejo conocimiento conocimientos ' +
  'requisito requisitos funcion funciones principales responsable nivel area áreas areas equipo personas ' +
  'ficticio ficticia ficticios demostracion demostración ejemplo prueba material proyecto academica académica ' +
  'apoyar apoyan apoya asegurar asegura aseguran realizar realiza realizan buscamos contar cuenta cuentan participar participa').split(' '));

const normalizar = (texto) => texto.toLowerCase().normalize('NFD').replace(/\p{M}/gu, '');
const raiz = (palabra) => palabra.slice(0, 6);

// Palabras relevantes (5 letras o más), conservando la forma original para mostrarlas
function terminosDe(texto) {
  const lista = [];
  for (const original of (texto ?? '').toLowerCase().match(/\p{L}{5,}/gu) ?? []) {
    const normal = normalizar(original);
    if (!VACIAS.has(normal)) lista.push({ original, raiz: raiz(normal) });
  }
  return lista;
}

// Líneas del CV que sirven como cita: sin datos de contacto y con largo razonable
function lineasDelCv(texto) {
  // Une las líneas cortadas por el ancho de página (la siguiente empieza en minúscula) y separa oraciones
  const unido = texto.replace(/\n(?=[a-záéíóúüñ(])/g, ' ');
  return unido.split(/\n|(?<=\.)\s+/).map((linea) => linea.replace(/^[•\-–·*\s]+/, '').trim())
    .filter((linea) => linea.length >= 25 && linea.length <= 240)
    .filter((linea) => !/@|\+?\d[\d\s]{7,}/.test(linea) && !/cv ficticio|material de (prueba|demostracion)|no corresponde a una persona/.test(normalizar(linea)));
}

const citar = (linea) => (linea.length > 150 ? linea.slice(0, 147).trimEnd() + '…' : linea).replace(/\.$/, '');

const preguntaExperiencia = [
  '¿Qué hiciste tú personalmente y qué resultado concreto obtuviste?',
  '¿Qué dificultades enfrentaste y cómo las resolviste?',
];

export const DESCRIPCION_MODELO_CV = {
  modelo: 'Comparación de CV y oferta con similitud TF-IDF',
  criterio: 'Busca en el texto del CV los términos de los requisitos y funciones de la oferta, cita las líneas del CV ' +
    'con más coincidencias, compara el CV con perfiles de competencia y señala requisitos que el CV no menciona.',
  limitacion: 'Solo lee CV en PDF con texto (no escaneados) y compara palabras, no significados: puede omitir sinónimos ' +
    'o experiencia descrita con otras palabras. El porcentaje es orientativo y no decide la contratación ni el descarte. ' +
    'El analista debe revisar y adaptar cada pregunta. El CV se procesa en el servidor y no se envía a terceros.',
};

export function sugerirPreguntasConCv(oferta, textoCv) {
  const texto = (textoCv ?? '').trim();
  if (texto.length < 40) {
    return {
      ...DESCRIPCION_MODELO_CV, cvLeido: false, adecuacion: null,
      aviso: 'No se pudo leer texto en el CV (por ejemplo, si es un documento escaneado). Se muestran preguntas basadas solo en la oferta.',
      sugerencias: sugerirPreguntas(oferta).map((s) => ({ ...s, tipo: 'oferta', fundamento: 'Basada solo en la oferta.' })),
    };
  }

  // 1. Requisitos de la oferta y su presencia en el CV
  const raicesCv = new Set(terminosDe(texto).map((t) => t.raiz));
  // Los requisitos pesan más que las funciones, y estas más que la descripción
  const frecuencia = new Map();
  const fuentes = [[oferta.requisitos, 3], [oferta.cargo, 2], [oferta.funciones, 2], [oferta.descripcion, 1]];
  fuentes.forEach(([campo, peso], orden) => {
    for (const termino of terminosDe(campo)) {
      const actual = frecuencia.get(termino.raiz) ?? { ...termino, peso: 0, orden };
      actual.peso += peso;
      frecuencia.set(termino.raiz, actual);
    }
  });
  const clave = [...frecuencia.values()].sort((a, b) => b.peso - a.peso || a.orden - b.orden).slice(0, 18);
  const encontrados = clave.filter((t) => raicesCv.has(t.raiz));
  const faltantes = clave.filter((t) => !raicesCv.has(t.raiz));
  const raicesOferta = new Set(clave.map((t) => t.raiz));

  const sugerencias = [];

  // 2. Preguntas que citan líneas del CV relacionadas con el cargo
  const lineas = lineasDelCv(texto).map((linea) => {
    const propias = [...new Set(terminosDe(linea).map((t) => t.raiz))].filter((r) => raicesOferta.has(r));
    return { linea, coincidencias: propias.map((r) => frecuencia.get(r).original) };
  }).filter((l) => l.coincidencias.length).sort((a, b) => b.coincidencias.length - a.coincidencias.length);
  lineas.slice(0, 2).forEach(({ linea, coincidencias }, i) => sugerencias.push({
    tipo: 'experiencia', tema: 'Experiencia del CV relacionada con el cargo',
    pregunta: `En tu CV indicas: «${citar(linea)}». ${preguntaExperiencia[i]}`,
    fundamento: 'Línea del CV con términos de la oferta.', terminos: coincidencias.slice(0, 5),
  }));

  // 3. Competencia relevante para el cargo y presente en el CV
  const entradaOferta = vector([oferta.cargo, oferta.descripcion, oferta.funciones, oferta.requisitos].join(' '));
  const entradaCv = vector(texto);
  // Para mostrar las palabras del CV con sus tildes originales
  const formaOriginal = new Map((texto.toLowerCase().match(/\p{L}{4,}/gu) ?? []).map((p) => [normalizar(p), p]));
  const mostrar = (palabras) => palabras.map((p) => formaOriginal.get(p) ?? p);
  const similitud = (entrada, tema) => {
    const norma = magnitud(entrada);
    let producto = 0;
    const terminos = [];
    for (const [palabra, peso] of entrada) {
      if (!tema.centroide.has(palabra)) continue;
      producto += peso * tema.centroide.get(palabra);
      terminos.push([palabra, peso * tema.centroide.get(palabra)]);
    }
    return { valor: norma ? producto / (norma * tema.magnitud) : 0,
      terminos: terminos.sort((a, b) => b[1] - a[1]).slice(0, 4).map(([p]) => p) };
  };
  const temas = modelo.map((tema) => ({ tema, oferta: similitud(entradaOferta, tema), cv: similitud(entradaCv, tema) }))
    .filter((t) => t.oferta.valor > 0)
    .sort((a, b) => b.oferta.valor * (b.cv.valor + 0.05) - a.oferta.valor * (a.cv.valor + 0.05));
  const principal = temas[0];
  if (principal) {
    const conEvidencia = principal.cv.valor > 0;
    sugerencias.push({
      tipo: 'competencia', tema: principal.tema.nombre,
      pregunta: (conEvidencia ? `Tu CV menciona ${mostrar(principal.cv.terminos).join(', ')}. `
        : `El cargo requiere ${principal.tema.nombre.toLowerCase()} y tu CV no lo detalla. `) + principal.tema.pregunta,
      fundamento: conEvidencia ? 'Competencia importante para el cargo con evidencia en el CV.'
        : 'Competencia importante para el cargo sin evidencia clara en el CV.',
      terminos: conEvidencia ? mostrar(principal.cv.terminos) : principal.oferta.terminos,
    });
  }

  // 4. Brecha: requisitos de la oferta que el CV no menciona
  if (faltantes.length) {
    const nombres = faltantes.slice(0, 3).map((t) => t.original);
    const lista = nombres.length > 1 ? nombres.slice(0, -1).join(', ') + ' y ' + nombres.at(-1) : nombres[0];
    sugerencias.push({
      tipo: 'brecha', tema: 'Requisitos que el CV no menciona',
      pregunta: `La oferta menciona ${lista}, pero tu CV no lo hace. ¿Tienes experiencia o formación relacionada? Cuéntame un ejemplo concreto.`,
      fundamento: 'Términos de la oferta ausentes en el CV.', terminos: nombres,
    });
  }

  return {
    ...DESCRIPCION_MODELO_CV, cvLeido: true,
    adecuacion: {
      porcentaje: clave.length ? Math.round((encontrados.length / clave.length) * 100) : 0,
      encontrados: encontrados.map((t) => t.original), faltantes: faltantes.map((t) => t.original),
    },
    sugerencias,
  };
}
