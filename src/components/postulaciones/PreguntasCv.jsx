import { useEffect, useState } from 'react';
import { api } from '../../services/api';

const etiquetaTipo = {
  experiencia: 'Basada en el CV',
  competencia: 'Competencia del cargo',
  brecha: 'Requisito no mencionado en el CV',
  oferta: 'Basada en la oferta',
};

/**
 * Preguntas de entrevista sugeridas por IA a partir del CV del postulante y la oferta.
 * Es un apoyo para el analista: no decide nada y cada pregunta se revisa antes de usarla.
 * Props: postulacion ({ id, nombre, cargo }), onCerrar(fn)
 */
export default function PreguntasCv({ postulacion, onCerrar }) {
  const [resultado, setResultado] = useState(null);
  const [error, setError] = useState('');

  useEffect(() => {
    let vigente = true;
    setResultado(null);
    setError('');
    api.preguntasCv(postulacion.id)
      .then((datos) => vigente && setResultado(datos))
      .catch((err) => vigente && setError(err.message));
    return () => { vigente = false; };
  }, [postulacion.id]);

  return (
    <section className="aq-panel mt-4" aria-label="Preguntas sugeridas según el CV">
      <div className="d-flex justify-content-between align-items-start gap-2">
        <div>
          <h2 className="h5 mb-1">Preguntas para la entrevista de {postulacion.nombre}</h2>
          <p className="text-body-secondary small mb-0">Comparación entre su CV y la oferta de {postulacion.cargo}.</p>
        </div>
        <button type="button" className="btn-close" aria-label="Cerrar preguntas" onClick={onCerrar} />
      </div>

      {!resultado && !error && <p className="mt-3 mb-0" role="status">Analizando el CV…</p>}
      {error && <p className="alert alert-danger mt-3 mb-0" role="alert">{error}</p>}

      {resultado && (
        <div className="mt-3" aria-live="polite">
          <p className="alert alert-warning small">
            <strong>Revisión humana obligatoria.</strong> Las preguntas son sugerencias; el analista las revisa y adapta.
            La IA no decide la contratación ni el descarte.
          </p>
          {resultado.aviso && <p className="alert alert-info small">{resultado.aviso}</p>}

          {resultado.adecuacion && (
            <div className="mb-3">
              <p className="mb-1">
                <strong>Coincidencia orientativa con la oferta: {resultado.adecuacion.porcentaje}%</strong>
              </p>
              <div className="progress mb-2" role="progressbar" aria-label="Coincidencia orientativa"
                aria-valuenow={resultado.adecuacion.porcentaje} aria-valuemin="0" aria-valuemax="100">
                <div className="progress-bar" style={{ width: `${resultado.adecuacion.porcentaje}%` }} />
              </div>
              <small className="d-block">En el CV: {resultado.adecuacion.encontrados.join(', ') || 'ninguno'}</small>
              <small className="d-block">No aparecen en el CV: {resultado.adecuacion.faltantes.join(', ') || 'ninguno'}</small>
            </div>
          )}

          <ol className="ps-3">
            {resultado.sugerencias.map((s, i) => (
              <li key={i} className="mb-3">
                <span className="badge text-bg-light border me-2">{etiquetaTipo[s.tipo] ?? s.tema}</span>
                <p className="mb-1 mt-1">{s.pregunta}</p>
                <small className="text-body-secondary">
                  {s.fundamento}{s.terminos?.length ? ` Términos: ${s.terminos.join(', ')}.` : ''}
                </small>
              </li>
            ))}
          </ol>

          <details className="small">
            <summary>Cómo se generan estas preguntas</summary>
            <p className="mb-1 mt-2"><strong>{resultado.modelo}.</strong> {resultado.criterio}</p>
            <p className="mb-0">{resultado.limitacion}</p>
          </details>
        </div>
      )}
    </section>
  );
}
