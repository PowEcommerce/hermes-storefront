// Recorridos del árbol de categorías. Puro: lo usan lib/categorias.ts y los tests.
import type { NodoDeCategoria } from './categorias';

/** De la raíz a la categoría, inclusive; null si no está en el menú. */
export function caminoDe(arbol: NodoDeCategoria[], slug: string): NodoDeCategoria[] | null {
  for (const n of arbol) {
    if (!n.slug) continue;
    if (n.slug.toLowerCase() === slug.toLowerCase()) return [n];
    const resto = caminoDe(n.children ?? [], slug);
    if (resto) return [n, ...resto];
  }
  return null;
}

/** El camino más largo entre los de esas categorías (a igual largo, la primera); [] si ninguna está en el menú. */
export function caminoMasEspecifico(arbol: NodoDeCategoria[], slugs: string[]): NodoDeCategoria[] {
  let mejor: NodoDeCategoria[] = [];
  for (const s of slugs) {
    const c = caminoDe(arbol, s);
    if (c && c.length > mejor.length) mejor = c;
  }
  return mejor;
}

/** Las categorías del menú con algo para mostrar (propio o de una hija), sin repetir. */
export function conProductos(arbol: NodoDeCategoria[], cuantos: ReadonlyMap<string, number>): string[] {
  const out = new Set<string>();
  const mirar = (n: NodoDeCategoria): boolean => {
    const hijas = (n.children ?? []).map(mirar).some(Boolean);
    const tiene = hijas || (cuantos.get(n.slug ?? '') ?? 0) > 0;
    if (tiene && n.slug) out.add(n.slug);
    return tiene;
  };
  arbol.forEach(mirar);
  return [...out];
}
