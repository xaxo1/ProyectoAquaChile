import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router-dom';
import { vi } from 'vitest';
import MenuAcciones from './MenuAcciones';

const montar = (acciones, props = {}) => render(
  <MemoryRouter>
    <p>Fuera del menú</p>
    <MenuAcciones etiqueta="Más acciones para Técnico" acciones={acciones} {...props} />
  </MemoryRouter>
);
const abrir = () => userEvent.click(screen.getByRole('button', { name: 'Más acciones para Técnico' }));

describe('MenuAcciones', () => {
  it('ejecuta la acción elegida y cierra el menú', async () => {
    const editar = vi.fn();
    montar([{ texto: 'Editar', icono: 'bi-pencil', onClick: editar }, false, { texto: 'Eliminar', peligro: true, separado: true, onClick: vi.fn() }]);
    const boton = screen.getByRole('button', { name: 'Más acciones para Técnico' });
    expect(boton).toHaveAttribute('aria-expanded', 'false');
    await abrir();
    expect(boton).toHaveAttribute('aria-expanded', 'true');
    expect(screen.getAllByRole('menuitem')).toHaveLength(2);
    expect(screen.getByRole('menuitem', { name: 'Eliminar' })).toHaveClass('aq-menu__item--peligro');
    await userEvent.click(screen.getByRole('menuitem', { name: 'Editar' }));
    expect(editar).toHaveBeenCalledOnce();
    expect(screen.queryByRole('menu')).not.toBeInTheDocument();
  });

  it('se recorre con flechas, se cierra con Escape o con un clic fuera', async () => {
    const user = userEvent.setup();
    montar([
      { texto: 'Ver en el portal', href: '/oportunidades/1' },
      { texto: 'Descargar', href: '/cv', download: 'cv.pdf' },
      { texto: 'Editar', to: '/ofertas/1/editar' },
      { texto: 'Bloqueada', disabled: true, onClick: vi.fn() },
    ], { aviso: true });
    expect(screen.getByRole('button', { name: 'Más acciones para Técnico' })).toHaveClass('aq-menu__boton--aviso');
    await user.click(screen.getByRole('button', { name: 'Más acciones para Técnico' }));
    const portal = screen.getByRole('menuitem', { name: 'Ver en el portal' });
    expect(portal).toHaveFocus();
    expect(portal).toHaveAttribute('target', '_blank');
    expect(screen.getByRole('menuitem', { name: 'Descargar' })).toHaveAttribute('download', 'cv.pdf');
    expect(screen.getByRole('menuitem', { name: 'Bloqueada' })).toBeDisabled();
    await user.keyboard('{ArrowDown}');
    expect(screen.getByRole('menuitem', { name: 'Descargar' })).toHaveFocus();
    await user.keyboard('{ArrowDown}{ArrowDown}');
    expect(portal).toHaveFocus();
    await user.keyboard('{ArrowUp}');
    expect(screen.getByRole('menuitem', { name: 'Editar' })).toHaveFocus();
    await user.keyboard('a');
    await user.keyboard('{Escape}');
    expect(screen.queryByRole('menu')).not.toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Más acciones para Técnico' })).toHaveFocus();

    await user.click(screen.getByRole('button', { name: 'Más acciones para Técnico' }));
    await user.click(screen.getByRole('menu'));
    expect(screen.getByRole('menu')).toBeInTheDocument();
    await user.click(screen.getByText('Fuera del menú'));
    expect(screen.queryByRole('menu')).not.toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: 'Más acciones para Técnico' }));
    window.dispatchEvent(new Event('resize'));
    expect(await screen.findByRole('button', { name: 'Más acciones para Técnico' })).toHaveAttribute('aria-expanded', 'false');
  });

  it('no muestra el botón si no hay acciones disponibles', () => {
    montar([false, null]);
    expect(screen.queryByRole('button')).not.toBeInTheDocument();
  });
});
