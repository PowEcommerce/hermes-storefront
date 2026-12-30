// El árbol del menú, para las migas (visibles y JSON-LD) y el sitemap.
import 'server-only';
import { cache } from 'react';
import { caminoDe, caminoMasEspecifico } from './arbol';
import { hermes } from './hermes';
import type { Miga } from './jsonld';
import { ROUTES } from './links';

export interface NodoDeCategoria {
  name?: string | null;
  slug?: string | null;
  children?: NodoDeCategoria[] | null;
}

export const getArbol = cache(async (): Promise<NodoDeCategoria[]> => {
  try {
    return (await hermes.catalog.categories()).categories as NodoDeCategoria[];
  } catch (e) {
    console.error('[hermes] categorías:', e);
    return [];
  }
});

const INICIO: Miga = { label: 'Inicio', href: '/' };
const aMigas = (camino: NodoDeCategoria[]): Miga[] =>
  camino.map((c) => ({ label: c.name || c.slug!, href: ROUTES.category(c.slug!) }));

/** Inicio › Mujer › Jeans. Una categoría fuera del menú: Inicio › Jeans. */
export async function migasDeCategoria(slug: string, nombre: string): Promise<Miga[]> {
  const camino = caminoDe(await getArbol(), slug);
  return [INICIO, ...(camino ? aMigas(camino) : [{ label: nombre, href: ROUTES.category(slug) }])];
}

/** Inicio › Mujer › Jeans › Producto, por la categoría más profunda del menú que tenga el producto. */
export async function migasDeProducto(
  categorias: { slug?: string | null; name?: string | null }[],
  producto: Miga,
): Promise<Miga[]> {
  const camino = caminoMasEspecifico(
    await getArbol(),
    categorias.flatMap((c) => (c.slug ? [c.slug] : [])),
  );
  return [INICIO, ...aMigas(camino), producto];
}
