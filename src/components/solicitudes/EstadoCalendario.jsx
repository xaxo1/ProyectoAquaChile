import { useState } from 'react';
import { api } from '../../services/api';

const estados = { pendiente: 'En cola', procesando: 'Sincronizando', enviado: 'Sincronizado', fallo: 'Requiere atención' };

export default function EstadoCalendario({ solicitud, esAnalista, onActualizar, className = 'aq-panel' }) {
  const [error, setError] = useState('');
  const [ocupado, setOcupado] = useState(false);
  const reintentar = async () => {
    setOcupado(true);
    setError('');
    try {
      await api.reintentarCalendario(solicitud.id);
      await onActualizar();
    } catch (error) {
      setError(error.message);
    } finally {
      setOcupado(false);
    }
  };

  return (
    <section className={className}>
      <h2 className="aq-panel__titulo">Invitación de Google Calendar y Meet</h2>
      <p>{estados[solicitud.estadoCalendario] ?? 'Se enviará al pasar a Entrevista agendada.'}</p>
      {solicitud.urlMeet && (
        <p className="aq-meet">
          <i className="bi bi-camera-video" aria-hidden="true" />
          <span>Reunión: <span className="aq-meet__url">{solicitud.urlMeet}</span></span>
        </p>
      )}
      {solicitud.calendarioDisponible === false && <p className="small text-body-secondary">Google Calendar está sin configurar.</p>}
      {error && <p className="alert alert-danger" role="alert">{error}</p>}
      <div className="d-flex gap-2 flex-wrap">
        {solicitud.urlMeet && <a className="btn btn-sm btn-primary" href={solicitud.urlMeet}
          target="_blank" rel="noopener noreferrer"><i className="bi bi-camera-video me-1" aria-hidden="true" />Unirse a Google Meet</a>}
        {solicitud.urlCalendario && <a className="btn btn-sm btn-outline-primary" href={solicitud.urlCalendario}
          target="_blank" rel="noopener noreferrer">Abrir en Calendar</a>}
        <button type="button" className="btn btn-sm btn-outline-secondary" disabled={ocupado} onClick={onActualizar}>Actualizar estado</button>
        {esAnalista && solicitud.estadoCalendario === 'fallo' && <button type="button" className="btn btn-sm btn-outline-primary"
          disabled={ocupado} onClick={reintentar}>Reintentar invitación</button>}
      </div>
    </section>
  );
}
