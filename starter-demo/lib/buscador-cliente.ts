'use client';
// Lo del buscador inteligente que corre en el NAVEGADOR: las sugerencias
// mientras se tipea y la medición del panel. La medición la manda el SDK
// (`@hermesecommerce/storefront/search`) a app/api/hermes/search-events.

import { useEffect, useRef, useState } from 'react';
import { trackSearch } from '@hermesecommerce/storefront/search';
import { RUTA_SUGERENCIAS, type SugerenciasDelPanel } from './buscador';

interface Sugerencias {
  datos: SugerenciasDelPanel | null;
  /** De qué término son. */
  de: string;
  fallo: boolean;
}
const NADA: Sugerencias = { datos: null, de: '', fallo: false };

/**
 * Las sugerencias de `q` (con `minimo` letras o más), pedidas a la ruta de la
 * tienda con una pausa corta entre teclas y cancelando el pedido anterior.
 * `datos` es null mientras no hay nada que mostrar. `fallo`: lo que está escrito no
 * se pudo buscar, que no es lo mismo que no encontrar nada. Nunca tira.
 */
export function useSugerencias(q: string, minimo: number): Sugerencias {
  const [estado, setEstado] = useState<Sugerencias>(NADA);
  const termino = q.trim();
  const alcanza = termino.length >= minimo;

  useEffect(() => {
    if (!alcanza) return;
    const control = new AbortController();
    const pausa = setTimeout(async () => {
      try {
        const r = await fetch(`${RUTA_SUGERENCIAS}?q=${encodeURIComponent(termino)}`, { signal: control.signal });
        if (!r.ok) throw new Error(`sugerencias → ${r.status}`);
        setEstado({ datos: (await r.json()) as SugerenciasDelPanel, de: termino, fallo: false });
      } catch {
        // Cancelado: ya se está pidiendo otro término.
        if (!control.signal.aborted) setEstado({ datos: null, de: termino, fallo: true });
      }
    }, 150);
    return () => {
      clearTimeout(pausa);
      control.abort();
    };
  }, [termino, alcanza]);

  if (!alcanza) return NADA;
  // El error es de ese término: con otra letra se prueba de nuevo.
  return estado.fallo && estado.de !== termino ? NADA : estado;
}

/**
 * Mide la búsqueda del panel (`search`, origin `panel`) cuando las
 * sugerencias de un término quedan a la vista un segundo (no por tecla).
 */
export function useMedirPanel(datos: SugerenciasDelPanel | null, de: string) {
  const medido = useRef('');
  useEffect(() => {
    if (!datos || !de || medido.current === de) return;
    const t = setTimeout(() => {
      medido.current = de;
      trackSearch({
        term: de,
        origin: 'panel',
        results_count: datos.total,
        attribution_token: datos.attribution_token,
        shown_products: datos.products.flatMap((p) => (p.pg_id ? [{ pg_id: p.pg_id, position: p.position }] : [])),
      });
    }, 1000);
    return () => clearTimeout(t);
  }, [datos, de]);
}
