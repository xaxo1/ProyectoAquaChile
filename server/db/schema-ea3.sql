-- Extensión de EA3. Las referencias a usuarios, candidatos y solicitudes se
-- verifican en la API. Así las tablas existentes conservan sus triggers y reglas.
CREATE TABLE IF NOT EXISTS sesiones (
  id         UUID PRIMARY KEY,
  usuario_id INTEGER NOT NULL,
  expira     TIMESTAMPTZ NOT NULL
);

CREATE TABLE IF NOT EXISTS ofertas (
  id                SERIAL PRIMARY KEY,
  cargo             VARCHAR(100) NOT NULL,
  familia_cargo     VARCHAR(50) NOT NULL,
  ubicacion         VARCHAR(60) NOT NULL,
  modalidad         VARCHAR(15) NOT NULL CHECK (modalidad IN ('Presencial', 'Híbrida', 'Remota')),
  fecha_publicacion DATE,
  publicada         BOOLEAN NOT NULL DEFAULT FALSE,
  cupos             INTEGER NOT NULL CHECK (cupos BETWEEN 1 AND 999),
  descripcion       TEXT NOT NULL,
  funciones         TEXT NOT NULL,
  requisitos        TEXT NOT NULL,
  beneficios        TEXT NOT NULL,
  sueldo            VARCHAR(120) NOT NULL,
  cerrada_en        TIMESTAMPTZ,
  motivo_cierre     VARCHAR(20) CHECK (motivo_cierre IN ('sin_cupos', 'administrativa')),
  CHECK (NOT publicada OR fecha_publicacion IS NOT NULL)
);

CREATE TABLE IF NOT EXISTS postulaciones (
  id           SERIAL PRIMARY KEY,
  oferta_id    INTEGER NOT NULL REFERENCES ofertas(id) ON DELETE RESTRICT,
  candidato_id INTEGER NOT NULL,
  email        VARCHAR(120) NOT NULL,
  fecha        TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  solicitud_id INTEGER UNIQUE,
  UNIQUE (oferta_id, email)
);

CREATE TABLE IF NOT EXISTS contenedores_cv (
  id             UUID PRIMARY KEY,
  postulacion_id INTEGER NOT NULL UNIQUE REFERENCES postulaciones(id) ON DELETE CASCADE,
  carpeta        VARCHAR(160) NOT NULL UNIQUE
);

CREATE TABLE IF NOT EXISTS archivos_cv (
  contenedor_id UUID PRIMARY KEY REFERENCES contenedores_cv(id) ON DELETE CASCADE,
  nombre        VARCHAR(180) NOT NULL,
  contenido     BYTEA NOT NULL CHECK (octet_length(contenido) BETWEEN 1 AND 5242880)
);

CREATE INDEX IF NOT EXISTS sesiones_expira_idx ON sesiones(expira);
CREATE INDEX IF NOT EXISTS postulaciones_candidato_idx ON postulaciones(candidato_id);

-- El servidor usa el propietario de estas tablas. Los roles públicos de una
-- plataforma con API automática quedan sin políticas de lectura o escritura.
ALTER TABLE sesiones ENABLE ROW LEVEL SECURITY;
ALTER TABLE ofertas ENABLE ROW LEVEL SECURITY;
ALTER TABLE postulaciones ENABLE ROW LEVEL SECURITY;
ALTER TABLE contenedores_cv ENABLE ROW LEVEL SECURITY;
ALTER TABLE archivos_cv ENABLE ROW LEVEL SECURITY;
