import { useCallback, useRef, useState } from 'react';
import { api } from '../../services/api';
import { useConsulta } from '../../services/useConsulta';
import { Cargando, ErrorCarga } from '../common/EstadoCarga';

const estados = { pendiente: 'En cola', procesando: 'Sincronizando', enviado: 'Sincronizado', fallo: 'Requiere atención' };

function Estado({ registro }) {
  if (!registro?.estado) return null;
  return <small className={registro.estado === 'fallo' ? 'text-danger' : 'text-body-secondary'}>
    {estados[registro.estado]}{registro.error ? ' · ' + registro.error : ''}
  </small>;
}

export default function DocumentosDrive({ id }) {
  const [abierto, setAbierto] = useState(false);
  return (
    <section className="aq-panel mt-4">
      <div className="d-flex justify-content-between align-items-center gap-2">
        <h2 className="aq-panel__titulo mb-0">Documentos del candidato</h2>
        <button className="btn btn-sm btn-outline-primary" aria-expanded={abierto} type="button"
          onClick={() => setAbierto((valor) => !valor)}>
          {abierto ? 'Ocultar documentos' : 'Ver carpeta y documentos'}
        </button>
      </div>
      {abierto && <Expediente id={id} />}
    </section>
  );
}

function Expediente({ id }) {
  const cargar = useCallback(() => api.documentosDrive(id), [id]);
  const { datos, error, cargando, recargar } = useConsulta(cargar);
  const input = useRef(null);
  const [ocupado, setOcupado] = useState(false);
  const [errorAccion, setErrorAccion] = useState('');

  const ejecutar = async (accion) => {
    setOcupado(true);
    setErrorAccion('');
    try {
      await accion();
      recargar();
    } catch (error) {
      setErrorAccion(error.message);
    } finally {
      setOcupado(false);
    }
  };

  const adjuntar = (e) => {
    e.preventDefault();
    const archivo = input.current?.files[0];
    if (!archivo) {
      setErrorAccion('Selecciona un documento PDF.');
      return;
    }
    const datos = new FormData();
    datos.append('documento', archivo);
    ejecutar(async () => {
      await api.subirDocumentoDrive(id, datos);
      if (input.current) input.current.value = '';
    });
  };

  if (cargando) return <Cargando texto="Cargando los documentos…" />;
  if (error) return <ErrorCarga mensaje={error.message} onReintentar={recargar} />;

  return (
    <div className="mt-3">
      {errorAccion && <p className="alert alert-danger" role="alert">{errorAccion}</p>}
      {!datos.disponible && <p className="small text-body-secondary">Google Drive está sin configurar. Los documentos se guardan en la app y quedan en cola.</p>}
      <div className="d-flex align-items-center flex-wrap gap-2 mb-3">
        {datos.carpeta?.url && <a href={datos.carpeta.url} target="_blank" rel="noopener noreferrer">Abrir carpeta en Google Drive</a>}
        <Estado registro={datos.carpeta} />
        <button type="button" className="btn btn-sm btn-outline-primary" disabled={ocupado}
          onClick={() => ejecutar(() => api.sincronizarDrive(id))}>
          {datos.carpeta ? 'Sincronizar carpeta y CV' : 'Preparar carpeta privada'}
        </button>
        <button type="button" className="btn btn-sm btn-outline-secondary" onClick={recargar}>Actualizar estado</button>
      </div>
      {datos.documentos.length > 0 && (
        <ul className="list-group list-group-flush mb-3">
          {datos.documentos.map((doc) => (
            <li className="list-group-item px-0 d-flex flex-wrap align-items-center gap-2" key={doc.id}>
              <a href={`/api/candidatos/${id}/documentos-drive/${doc.id}/archivo`} download>{doc.nombre}</a>
              {doc.postulacionId && <span className="badge text-bg-secondary">CV</span>}
              <Estado registro={doc} />
              {doc.url && <a className="small ms-auto" href={doc.url} target="_blank" rel="noopener noreferrer">Ver en Drive</a>}
            </li>
          ))}
        </ul>
      )}
      <form onSubmit={adjuntar}>
        <label className="form-label" htmlFor={`adjunto-candidato-${id}`}>Documento PDF</label>
        <div className="d-flex align-items-end flex-wrap gap-2">
          <input id={`adjunto-candidato-${id}`} className="form-control w-auto" ref={input} type="file"
            accept=".pdf,application/pdf" />
          <button className="btn btn-primary" type="submit" disabled={ocupado}>Adjuntar documento</button>
        </div>
      </form>
    </div>
  );
}
