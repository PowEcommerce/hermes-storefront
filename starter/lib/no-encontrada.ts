import 'server-only';
import { notFound, permanentRedirect } from 'next/navigation';
import { conMedicion, pedirRedireccion, TAG_REDIRECCIONES } from './redirecciones';
import { slugDe, urlDefinitiva } from './urls';

type SP = Record<string, string | string[] | undefined>;

async function enTexto(searchParams?: SP | Promise<SP>): Promise<string> {
  const q = new URLSearchParams();
  for (const [k, v] of Object.entries((await searchParams) ?? {})) for (const x of [v ?? []].flat()) q.append(k, x);
  return q.toString();
}

/**
 * Una página que no existe (un producto o una categoría que se dio de baja o
 * cambió de slug): si la marca cargó una redirección, va ahí (308), con la
 * medición de la visita; si no, 404 real. Nunca a la home. Las dadas de baja
 * (410) las contesta antes el middleware (lib/bajas.ts).
 *
 * Si Hermes no contesta, TIRA (5xx, sin caché): no se sabe si la página se
 * mudó, y un 404 la sacaría de Google.
 */
export async function noEncontrada(ruta: string, searchParams?: SP | Promise<SP>): Promise<never> {
  const r = await pedirRedireccion(ruta, { next: { tags: [TAG_REDIRECCIONES], revalidate: 3600 } });
  if (r?.status === 301) {
    const [path, query = ''] = r.location.split(/\?(.*)/s);
    const destino = urlDefinitiva(path, query) ?? r.location;
    // Una redirección a esta misma página, aunque cambie la query, no termina nunca.
    if (slugDe(destino.split('?')[0]) !== slugDe(ruta)) permanentRedirect(conMedicion(destino, await enTexto(searchParams)));
  }
  notFound();
}

/** La misma página en su dirección definitiva: 308, con los parámetros de la visita. */
async function irA(ruta: string, searchParams?: SP | Promise<SP>): Promise<never> {
  const q = await enTexto(searchParams);
  permanentRedirect(q ? `${ruta}?${q}` : ruta);
}

/**
 * Para una categoría: la API la encuentra con cualquier mayúscula y contesta su
 * slug real, así que si se pidió `/categorias/JEANS` va a `/categorias/jeans`.
 * Igual con un espacio de más al final (`/categorias/jeans%20`).
 */
export async function irASlugReal(slug: string, real: string | null | undefined, rutaDe: (slug: string) => string, searchParams?: SP): Promise<void> {
  if (real && real !== slug && real.toLowerCase() === slug.trim().toLowerCase()) await irA(rutaDe(real), searchParams);
}

/**
 * Para un producto, una landing o una página del backoffice que no existe: la
 * API distingue mayúsculas, así que un link viejo a `/productos/Remera` puede
 * ser `/productos/remera`. Si existe en minúsculas, va ahí; si no, sigue.
 */
export async function probarEnMinusculas(
  slug: string,
  existe: (slug: string) => Promise<boolean>,
  rutaDe: (slug: string) => string,
  searchParams?: SP | Promise<SP>,
): Promise<void> {
  const otro = slug.trim().toLowerCase();
  if (otro && otro !== slug && (await existe(otro))) await irA(rutaDe(otro), searchParams);
}
