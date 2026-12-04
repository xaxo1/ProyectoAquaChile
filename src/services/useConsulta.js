import { useEffect, useState } from 'react';

export function useConsulta(cargar) {
  const [estado, setEstado] = useState({ datos: null, error: null, cargando: true });
  const [version, setVersion] = useState(0);

  useEffect(() => {
    let activo = true;
    setEstado({ datos: null, error: null, cargando: true });
    cargar().then((datos) => {
      if (activo) setEstado({ datos, error: null, cargando: false });
    }).catch((error) => {
      if (activo) setEstado({ datos: null, error, cargando: false });
    });
    return () => { activo = false; };
  }, [cargar, version]);

  return { ...estado, recargar: () => setVersion((v) => v + 1) };
}
