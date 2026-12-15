import { useEffect, useState } from 'react';
import { useAuth } from '../../context/AuthContext';
import { api } from '../../services/api';
import { REGEX_EMAIL } from '../../utils/validaciones';

/**
 * Botón y paso de «cuenta corporativa». Simula el inicio de sesión con Microsoft Entra ID:
 * en producción este botón redirigiría a Microsoft y el backend validaría el ID token recibido.
 */
export default function AccesoCorporativo() {
  const { iniciarSesionCorporativa } = useAuth();
  const [disponible, setDisponible] = useState(false);
  const [abierto, setAbierto] = useState(false);
  const [email, setEmail] = useState('');
  const [error, setError] = useState('');
  const [enviando, setEnviando] = useState(false);

  useEffect(() => {
    let activo = true;
    api.accesoCorporativo().then((config) => { if (activo) setDisponible(Boolean(config?.disponible)); }).catch(() => {});
    return () => { activo = false; };
  }, []);

  if (!disponible) return null;

  const continuar = async (e) => {
    e.preventDefault();
    if (!REGEX_EMAIL.test(email.trim())) {
      setError('Ingresa tu correo corporativo.');
      return;
    }
    setEnviando(true);
    setError('');
    try {
      await iniciarSesionCorporativa(email.trim());
    } catch (err) {
      setError(err.message);
      setEnviando(false);
    }
  };

  return (
    <div className="aq-corporativo">
      <div className="aq-separador"><span>o</span></div>
      {!abierto ? (
        <button type="button" className="btn btn-outline-secondary w-100 aq-btn-corporativo" onClick={() => setAbierto(true)}>
          <i className="bi bi-building-lock" aria-hidden="true" />
          Ingresar con cuenta corporativa
        </button>
      ) : (
        <form className="aq-corporativo__paso" onSubmit={continuar} noValidate aria-labelledby="titulo-corporativo">
          <p className="aq-corporativo__etiqueta">Simulación · Microsoft Entra ID</p>
          <h2 className="h6 fw-bold mb-1" id="titulo-corporativo">Cuenta corporativa AquaChile</h2>
          <p className="small text-body-secondary mb-3">
            En producción aquí se abriría el inicio de sesión de Microsoft. En esta simulación ingresa el correo de una
            cuenta del directorio: el sistema emite y valida un token de identidad y te asigna el rol de esa cuenta.
          </p>
          {error && <p className="alert alert-danger py-2 small" role="alert">{error}</p>}
          <label htmlFor="correo-corporativo" className="form-label">Correo corporativo</label>
          {/* eslint-disable-next-line jsx-a11y/no-autofocus -- el paso se abre por acción explícita de la persona */}
          <input id="correo-corporativo" type="email" autoComplete="username" className="form-control mb-3"
            value={email} onChange={(e) => setEmail(e.target.value)} autoFocus />
          <div className="d-flex gap-2">
            <button type="button" className="btn btn-outline-secondary" onClick={() => { setAbierto(false); setError(''); }}>Volver</button>
            <button type="submit" className="btn btn-primary flex-grow-1" disabled={enviando}>
              {enviando ? 'Validando identidad…' : 'Continuar'}
            </button>
          </div>
        </form>
      )}
    </div>
  );
}
