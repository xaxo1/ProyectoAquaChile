import { useCallback, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { api } from '../../services/api';
import { useConsulta } from '../../services/useConsulta';
import { validarCv, validarPostulante } from '../../utils/reclutamiento';
import { formatearFecha } from '../../utils/formatters';
import { Cargando, ErrorCarga } from '../../components/common/EstadoCarga';

const datosOferta = [
  ['Descripción', 'descripcion'], ['Funciones principales', 'funciones'],
  ['Requisitos', 'requisitos'], ['Beneficios', 'beneficios'],
];

export default function OfertaPublica({ postulando = false }) {
  const { id } = useParams();
  const cargar = useCallback(() => api.ofertaPublica(id), [id]);
  const { datos: oferta, error, cargando, recargar } = useConsulta(cargar);
  if (cargando) return <div className="aq-panel"><Cargando /></div>;
  if (error) return (
    <div className="aq-panel aq-oferta-lectura">
      <ErrorCarga mensaje={error.message} onReintentar={error.status === 404 ? undefined : recargar} />
      <Link to="/oportunidades">Volver a oportunidades</Link>
    </div>
  );

  if (postulando) return <FormularioPostular key={oferta.id} oferta={oferta} />;

  return (
    <article className="aq-panel aq-oferta-lectura">
      <Link to="/oportunidades" className="small"><i className="bi bi-arrow-left me-1" aria-hidden="true" />Oportunidades</Link>
      <header className="aq-oferta-lectura__encabezado my-4">
        <div>
          <p className="aq-oferta-card__familia mb-1">{oferta.familiaCargo}</p>
          <h1 className="h2 mb-1">{oferta.cargo}</h1>
          <p className="text-body-secondary mb-0">{oferta.ubicacion} · {oferta.modalidad}</p>
        </div>
        <Link className="btn btn-primary" to={`/oportunidades/${id}/postular`}>Postular</Link>
      </header>
      <dl className="aq-datos mb-4">
        <div><dt>Publicación</dt><dd>{formatearFecha(oferta.fechaPublicacion)}</dd></div>
        <div><dt>Cupos</dt><dd>{oferta.cupos}</dd></div>
        <div><dt>Sueldo o rango salarial</dt><dd>{oferta.sueldo}</dd></div>
      </dl>
      {datosOferta.map(([titulo, campo]) => (
        <section className="mb-4" key={campo}>
          <h2 className="h5">{titulo}</h2>
          <p className="aq-texto-multilinea mb-0">{oferta[campo]}</p>
        </section>
      ))}
    </article>
  );
}

const campos = [
  ['nombre', 'Nombre completo', 'text', 'name', 100],
  ['email', 'Correo electrónico', 'email', 'email', 120],
  ['telefono', 'Teléfono de contacto', 'tel', 'tel', 20],
];

function FormularioPostular({ oferta }) {
  const [datos, setDatos] = useState({ nombre: '', email: '', telefono: '' });
  const [cv, setCv] = useState(null);
  const [errores, setErrores] = useState({});
  const [error, setError] = useState('');
  const [enviando, setEnviando] = useState(false);
  const [confirmacion, setConfirmacion] = useState(null);

  const enviar = async (e) => {
    e.preventDefault();
    const camposInvalidos = validarPostulante(datos);
    const errorCv = validarCv(cv);
    if (errorCv) camposInvalidos.cv = errorCv;
    setErrores(camposInvalidos);
    setError('');
    if (Object.keys(camposInvalidos).length) return;

    const adjunto = new FormData();
    for (const [campo, valor] of Object.entries(datos)) adjunto.append(campo, valor.trim());
    adjunto.append('ofertaId', oferta.id);
    adjunto.append('cv', cv);

    setEnviando(true);
    try {
      setConfirmacion(await api.enviarPostulacion(adjunto));
    } catch (fallo) {
      setError(fallo.message);
      setErrores(fallo.errores);
    } finally {
      setEnviando(false);
    }
  };

  if (confirmacion) return (
    <section className="aq-panel aq-formulario text-center py-5">
      <i className="bi bi-check-circle aq-icono-exito" aria-hidden="true" />
      <h1 className="h3 mt-3">Postulación recibida</h1>
      <p>Tu postulación para <strong>{oferta.cargo}</strong> quedó registrada y recibimos tu CV. Folio {confirmacion.id}.</p>
      <Link className="btn btn-primary" to="/oportunidades">Ver otras oportunidades</Link>
    </section>
  );

  return (
    <section className="aq-panel aq-formulario">
      <Link className="small" to={`/oportunidades/${oferta.id}`}>Volver al detalle</Link>
      <h1 className="h2 mt-3 mb-1">Postula a esta oferta</h1>
      <p className="text-body-secondary">{oferta.cargo} · {oferta.ubicacion}</p>
      <p className="small text-body-secondary">Tus datos y tu CV se guardan de forma privada y solo los revisa el equipo de reclutamiento de AquaChile. Recibirás un correo de confirmación.</p>
      {error && <div className="alert alert-danger" role="alert">{error}</div>}
      <form onSubmit={enviar} noValidate>
        {campos.map(([campo, etiqueta, tipo, autocomplete, limite]) => (
          <div className="mb-3" key={campo}>
            <label className="form-label" htmlFor={`post-${campo}`}>{etiqueta}</label>
            <input id={`post-${campo}`} className={`form-control ${errores[campo] ? 'is-invalid' : ''}`}
              type={tipo} autoComplete={autocomplete} maxLength={limite} value={datos[campo]}
              aria-invalid={Boolean(errores[campo])} aria-describedby={errores[campo] ? `error-${campo}` : undefined}
              onChange={(e) => setDatos({ ...datos, [campo]: e.target.value })} required />
            {errores[campo] && <div className="invalid-feedback" id={`error-${campo}`}>{errores[campo]}</div>}
          </div>
        ))}
        <div className="mb-4">
          <label htmlFor="post-cv" className="form-label">CV en PDF</label>
          <input id="post-cv" className={`form-control ${errores.cv ? 'is-invalid' : ''}`} type="file"
            accept=".pdf,application/pdf" required aria-invalid={Boolean(errores.cv)} aria-describedby="post-cv-ayuda"
            onChange={(e) => setCv(e.target.files[0] ?? null)} />
          <div className="form-text" id="post-cv-ayuda">Tamaño máximo de 4 MB. Solo el equipo de reclutamiento puede descargarlo.</div>
          {errores.cv && <div className="invalid-feedback" role="alert">{errores.cv}</div>}
        </div>
        <button type="submit" className="btn btn-primary" disabled={enviando}>{enviando ? 'Enviando…' : 'Confirmar postulación'}</button>
      </form>
    </section>
  );
}
