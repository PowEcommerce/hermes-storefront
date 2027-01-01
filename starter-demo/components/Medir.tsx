'use client';

// Los eventos de ecommerce de Google Tag Manager. Los arma el servidor
// (`gtm…From`, con lib/gtm.ts) y acá sólo se empujan. Sin contenedor llegan en
// null y nada de esto hace nada. Medir nunca tira: no puede frenar la tienda.
import { useEffect, useRef, type ReactNode } from 'react';
import {
  gtmSelectItemFrom,
  trackGtm,
  trackGtmSearch,
  watchGtmSizeGuide,
  type GtmEvent,
  type GtmSearchEvent,
} from '@hermesecommerce/storefront/gtm';
import { finalizarCompra } from '@/app/checkout/actions';

/**
 * Qué se está viendo. Si no cambió, no se mide de nuevo aunque la página se
 * vuelva a dibujar (agregar al carrito, cambiar una cantidad, StrictMode).
 */
function vistaDe(e: GtmEvent): string {
  if (e.event === 'view_cart') return e.event;
  const ids = (e.ecommerce.items ?? []).map((i) => i.item_id).join();
  // Un listado con otro filtro u orden es otro, aunque traiga los mismos productos.
  return e.event === 'view_item_list' ? `${location.pathname}${location.search}|${ids}` : ids;
}

/**
 * Al mostrar una ficha (`view_item`), un listado (`view_item_list`) o el carrito
 * (`view_cart`). En la ficha, además, `click_tabla_talle` cada vez que se abre la
 * guía de talles: reconoce la solapa por su título, y un botón propio con
 * `data-guia-de-talles`.
 */
export function MedirVista({ evento }: { evento: GtmEvent | null }) {
  const medida = useRef('');
  useEffect(() => {
    if (!evento) return;
    const vista = vistaDe(evento);
    if (medida.current === vista) return;
    medida.current = vista;
    trackGtm(evento);
  }, [evento]);
  useEffect(() => watchGtmSizeGuide(evento), [evento]);
  return null;
}

/** Los resultados de una búsqueda (`search`), con o sin productos. Una vez por búsqueda. */
export function MedirTermino({ evento }: { evento: GtmSearchEvent | null }) {
  useEffect(() => void trackGtmSearch(evento), [evento]);
  return null;
}

/**
 * Un listado: mide que se mostró y, al tocar un producto, `select_item` con la
 * misma lista y posición. Envuelve la grilla sin tocar las tarjetas: cada una
 * dice cuál es con `data-variante` (components/ProductCard.tsx).
 */
export function MedirListado({ evento, children }: { evento: GtmEvent<'view_item_list'> | null; children: ReactNode }) {
  if (!evento) return children;
  return (
    <div
      style={{ display: 'contents' }}
      onClick={(e) => {
        const tocado = e.target as Element;
        const id = tocado.closest('a[href]')?.closest('[data-variante]')?.getAttribute('data-variante');
        // Un botón adentro de la tarjeta (favoritos, compra rápida) no abre la ficha.
        if (!id || tocado.closest('button')) return;
        const elegido = gtmSelectItemFrom(evento, id);
        // Después del toque: los tags no demoran el cambio de página.
        setTimeout(() => trackGtm(elegido));
      }}
    >
      <MedirVista evento={evento} />
      {children}
    </div>
  );
}

/**
 * El form de «Finalizar compra»: `begin_checkout` sale al tocarlo, antes de ir al
 * checkout, y una vez aunque se toque dos o se vuelva atrás. El checkout no lo manda.
 */
export function FormDeCompra({ evento, children }: { evento: GtmEvent<'begin_checkout'> | null; children: ReactNode }) {
  const medido = useRef(false);
  return (
    <form
      action={finalizarCompra}
      onSubmit={() => {
        if (!medido.current) medido.current = trackGtm(evento);
      }}
    >
      {children}
    </form>
  );
}
