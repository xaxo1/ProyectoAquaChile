import { Navigate, Outlet, useLocation } from 'react-router-dom';
import { useAuth } from '../../context/AuthContext';
import { Cargando } from '../common/EstadoCarga';

export default function RutaPrivada({ rol }) {
  const { autenticado, verificandoSesion, usuario } = useAuth();
  const location = useLocation();

  if (verificandoSesion) return <Cargando texto="Verificando sesión…" />;
  if (!autenticado) return <Navigate to="/login" replace state={{ desde: location.pathname }} />;
  if (rol && usuario.rol !== rol) {
    return <div className="alert alert-warning" role="alert">Esta sección está reservada para analistas de reclutamiento.</div>;
  }
  return <Outlet />;
}
