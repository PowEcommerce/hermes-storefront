// Los bloques de una categoría: los que la marca arma en el backoffice
// (Administrador de Contenidos → Categorías) y van arriba y abajo de los
// productos. Funciones puras, sin red: el pedido está en lib/content.ts.
import { normalizePageBlocks, type NormalizedPageBlocks, type NormalizePageBlocksOptions, type PageSection } from '@hermesecommerce/storefront';

export interface Franja {
  arriba: NormalizedPageBlocks;
  abajo: NormalizedPageBlocks;
}

const vacio = (): NormalizedPageBlocks => ({ sections: [], blocks: [] });
export const franjaVacia = (): Franja => ({ arriba: vacio(), abajo: vacio() });

/** ¿La marca tiene algún diseño de categoría publicado? Sin ninguno, la clave no viene y no se pide nada. */
export const hayDisenos = (config: unknown): boolean =>
  (config as { category_page_blocks?: unknown } | null)?.category_page_blocks === true;

/**
 * La respuesta de `/api/v2/pages/category/{slug}/page_blocks` → los bloques de
 * cada lugar. Sin `slot`, abajo; con uno que no conocemos, no se dibuja. Con
 * otra forma, sin bloques: la categoría se ve como siempre.
 */
export function franjaDe(json: unknown, opts?: NormalizePageBlocksOptions): Franja {
  const crudas = (json as { page_blocks?: unknown } | null)?.page_blocks;
  const secciones = (Array.isArray(crudas) ? crudas : []) as (PageSection & { slot?: unknown })[];
  const de = (va: (slot: unknown) => boolean) => normalizePageBlocks(secciones.filter((s) => s && va(s.slot)), opts);
  const arriba = de((slot) => slot === 'top');
  const abajo = de((slot) => slot === 'bottom' || slot == null);
  // `order` 1 es la foto que carga primero (PageBlocks): los de abajo siguen la
  // cuenta después de los productos, así ninguno le gana a lo que se ve antes.
  const seguido = <B extends { order: number }>(b: B): B => ({ ...b, order: b.order + arriba.blocks.length + 1 });
  return {
    arriba,
    abajo: { sections: abajo.sections.map((s) => ({ ...s, blocks: s.blocks.map(seguido) })), blocks: abajo.blocks.map(seguido) },
  };
}

/** Todos juntos, para pedir de una vez los productos que muestran. */
export const todosLosBloques = ({ arriba, abajo }: Franja): NormalizedPageBlocks => ({
  sections: [...arriba.sections, ...abajo.sections],
  blocks: [...arriba.blocks, ...abajo.blocks],
});
