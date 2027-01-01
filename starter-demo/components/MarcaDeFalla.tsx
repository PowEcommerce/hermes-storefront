'use client';

import { useServerInsertedHTML } from 'next/navigation';
import { useRef } from 'react';

type Pedido = { hermesFalla?: boolean };

/**
 * Si la API de Hermes falló mientras se armaba la página, deja anotado en el HTML
 * que puede faltarle algo (un talle, el menú): el hosting la muestra pero no la
 * guarda para las visitas que siguen. Va en el layout, y no se ve.
 *
 * El SDK anota la falla en el pedido. Se mira también al final de todo, cuando ya
 * terminó de armarse lo que llega de a partes (Suspense).
 */
export function MarcaDeFalla() {
  const pedido =
    typeof window === 'undefined'
      ? (globalThis as { __openNextAls?: { getStore?: () => Pedido | undefined } }).__openNextAls?.getStore?.()
      : undefined;
  const puesta = useRef(false);
  useServerInsertedHTML(() => {
    if (puesta.current || !pedido?.hermesFalla) return null;
    puesta.current = true;
    return <meta name="hermes-falla" content="1" />;
  });
  return null;
}
