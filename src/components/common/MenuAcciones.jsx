import { useEffect, useId, useLayoutEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';

/**
 * Menú de acciones secundarias de una fila (botón «⋯»).
 * Se posiciona con `position: fixed` para no quedar recortado dentro de `.table-responsive`.
 * Props:
 *  - etiqueta: nombre accesible del botón (ej. «Más acciones para Técnico eléctrico»)
 *  - acciones: [{ texto, icono?, onClick? | to? | href?, download?, peligro?, disabled?, separado? }]
 *  - aviso: muestra un punto de alerta sobre el botón (ej. un correo con fallo)
 */
export default function MenuAcciones({ etiqueta, acciones, aviso = false }) {
  const [abierto, setAbierto] = useState(false);
  const [posicion, setPosicion] = useState(null);
  const boton = useRef(null);
  const menu = useRef(null);
  const id = useId();
  const visibles = acciones.filter(Boolean);

  const cerrar = (devolverFoco = false) => {
    setAbierto(false);
    if (devolverFoco) boton.current?.focus();
  };

  useLayoutEffect(() => {
    if (!abierto || !boton.current) return;
    const rect = boton.current.getBoundingClientRect();
    const alto = menu.current?.offsetHeight ?? 0;
    const arriba = rect.bottom + alto + 8 > window.innerHeight && rect.top > alto + 8;
    setPosicion({
      top: arriba ? rect.top - alto - 4 : rect.bottom + 4,
      right: Math.max(8, window.innerWidth - rect.right),
    });
  }, [abierto]);

  useEffect(() => {
    if (!abierto) return undefined;
    menu.current?.querySelector('[role="menuitem"]:not([aria-disabled="true"])')?.focus();
    const fuera = (e) => {
      if (!menu.current?.contains(e.target) && !boton.current?.contains(e.target)) cerrar();
    };
    const tecla = (e) => { if (e.key === 'Escape') cerrar(true); };
    const mover = () => cerrar();
    document.addEventListener('mousedown', fuera);
    document.addEventListener('keydown', tecla);
    window.addEventListener('resize', mover);
    window.addEventListener('scroll', mover, true);
    return () => {
      document.removeEventListener('mousedown', fuera);
      document.removeEventListener('keydown', tecla);
      window.removeEventListener('resize', mover);
      window.removeEventListener('scroll', mover, true);
    };
  }, [abierto]);

  const navegar = (e) => {
    if (!['ArrowDown', 'ArrowUp'].includes(e.key)) return;
    e.preventDefault();
    const items = [...menu.current.querySelectorAll('[role="menuitem"]:not([aria-disabled="true"])')];
    const actual = items.indexOf(document.activeElement);
    const siguiente = e.key === 'ArrowDown' ? actual + 1 : actual - 1;
    items[(siguiente + items.length) % items.length]?.focus();
  };

  if (visibles.length === 0) return null;

  return (
    <div className="aq-menu">
      <button
        ref={boton}
        type="button"
        className={`btn btn-sm aq-menu__boton${aviso ? ' aq-menu__boton--aviso' : ''}`}
        aria-label={etiqueta}
        title="Más acciones"
        aria-haspopup="menu"
        aria-expanded={abierto}
        aria-controls={abierto ? id : undefined}
        onClick={() => setAbierto((v) => !v)}
      >
        <i className="bi bi-three-dots" aria-hidden="true" />
      </button>
      {abierto && (
        <ul
          ref={menu}
          id={id}
          role="menu"
          aria-label={etiqueta}
          className="aq-menu__lista"
          style={posicion ?? { visibility: 'hidden' }}
          onKeyDown={navegar}
        >
          {visibles.map((a) => {
            const clase = `aq-menu__item${a.peligro ? ' aq-menu__item--peligro' : ''}`;
            const contenido = <>{a.icono && <i className={`bi ${a.icono}`} aria-hidden="true" />}{a.texto}</>;
            const alElegir = () => { cerrar(); a.onClick?.(); };
            return (
              <li key={a.texto} role="none" className={a.separado ? 'aq-menu__separado' : undefined}>
                {a.to ? <Link role="menuitem" className={clase} to={a.to} onClick={() => cerrar()}>{contenido}</Link>
                  : a.href ? <a role="menuitem" className={clase} href={a.href} download={a.download}
                    target={a.download ? undefined : '_blank'} rel={a.download ? undefined : 'noopener noreferrer'}
                    onClick={() => cerrar()}>{contenido}</a>
                    : <button type="button" role="menuitem" className={clase} disabled={a.disabled}
                      aria-disabled={a.disabled || undefined} onClick={alElegir}>{contenido}</button>}
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}
