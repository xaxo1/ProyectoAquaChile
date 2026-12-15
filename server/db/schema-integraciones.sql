-- Integraciones. Las tablas de AquaChile que ya existen conservan sus reglas.
CREATE TABLE IF NOT EXISTS integracion_tareas (
  id             SERIAL PRIMARY KEY,
  clave          VARCHAR(180) NOT NULL UNIQUE,
  proveedor      VARCHAR(15) NOT NULL CHECK (proveedor IN ('correo', 'calendario', 'drive')),
  grupo          VARCHAR(100) NOT NULL,
  datos          JSONB NOT NULL,
  estado         VARCHAR(15) NOT NULL DEFAULT 'pendiente' CHECK (estado IN ('pendiente', 'procesando', 'enviado', 'fallo')),
  intentos       INTEGER NOT NULL DEFAULT 0,
  disponible_en  TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  reserva        UUID,
  reserva_hasta  TIMESTAMPTZ,
  ultimo_error   TEXT
);

CREATE TABLE IF NOT EXISTS postulacion_seguimiento (
  postulacion_id INTEGER PRIMARY KEY,
  analista_id    INTEGER NOT NULL,
  considerado_en TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS agenda_entrevistas (
  solicitud_id  INTEGER PRIMARY KEY,
  hora          VARCHAR(5),
  duracion      INTEGER CHECK (duracion BETWEEN 15 AND 240),
  analista_id   INTEGER NOT NULL,
  revision      UUID,
  evento_id     VARCHAR(100),
  url           TEXT,
  url_meet      TEXT,
  CHECK ((hora IS NULL) = (duracion IS NULL))
);

CREATE TABLE IF NOT EXISTS drive_carpetas (
  candidato_id INTEGER PRIMARY KEY,
  google_id    VARCHAR(150),
  url          TEXT
);

CREATE TABLE IF NOT EXISTS drive_documentos (
  id             SERIAL PRIMARY KEY,
  candidato_id   INTEGER NOT NULL,
  postulacion_id INTEGER UNIQUE,
  nombre         VARCHAR(180) NOT NULL,
  contenido      BYTEA CHECK (octet_length(contenido) BETWEEN 1 AND 5242880),
  google_id      VARCHAR(150),
  url            TEXT,
  CHECK ((postulacion_id IS NULL) <> (contenido IS NULL))
);

CREATE INDEX IF NOT EXISTS integracion_tareas_reserva_idx ON integracion_tareas(proveedor, estado, disponible_en, id);
CREATE INDEX IF NOT EXISTS integracion_tareas_grupo_idx ON integracion_tareas(grupo, id);
CREATE INDEX IF NOT EXISTS drive_documentos_candidato_idx ON drive_documentos(candidato_id);

ALTER TABLE integracion_tareas ENABLE ROW LEVEL SECURITY;
ALTER TABLE postulacion_seguimiento ENABLE ROW LEVEL SECURITY;
ALTER TABLE agenda_entrevistas ENABLE ROW LEVEL SECURITY;
ALTER TABLE drive_carpetas ENABLE ROW LEVEL SECURITY;
ALTER TABLE drive_documentos ENABLE ROW LEVEL SECURITY;
