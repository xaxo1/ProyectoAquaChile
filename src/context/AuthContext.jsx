import { createContext, useContext, useEffect, useState } from 'react';
import { api, onSesionExpirada } from '../services/api';

const AuthContext = createContext(null);

export function AuthProvider({ children }) {
  const [usuario, setUsuario] = useState(null);
  const [verificandoSesion, setVerificandoSesion] = useState(true);
  const [aviso, setAviso] = useState('');

  useEffect(() => {
    let activo = true;
    api.perfil().then((perfil) => {
      if (activo) setUsuario(perfil);
    }).catch((error) => {
      if (activo && error.status !== 401) setAviso(error.message);
    }).finally(() => {
      if (activo) setVerificandoSesion(false);
    });
    const desuscribir = onSesionExpirada(() => {
      setUsuario(null);
      setAviso('Tu sesión expiró. Vuelve a ingresar.');
    });
    return () => {
      activo = false;
      desuscribir();
    };
  }, []);

  const iniciarSesion = async (email, password) => {
    const datos = await api.login({ email, password });
    setUsuario(datos.usuario);
    setAviso('');
    return datos.usuario;
  };

  // Acceso corporativo (simulación de Microsoft Entra ID): el backend valida el ID token y abre la sesión
  const iniciarSesionCorporativa = async (email) => {
    const datos = await api.loginCorporativo(email);
    setUsuario(datos.usuario);
    setAviso('');
    return datos.usuario;
  };

  const cerrarSesion = async () => {
    await api.logout();
    setUsuario(null);
    setAviso('');
  };

  const valor = { usuario, verificandoSesion, autenticado: Boolean(usuario),
    esEvaluador: usuario?.rol === 'evaluador', aviso, iniciarSesion, iniciarSesionCorporativa, cerrarSesion };

  return <AuthContext.Provider value={valor}>{children}</AuthContext.Provider>;
}

export function useAuth() {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useAuth debe usarse dentro de <AuthProvider>');
  return ctx;
}
