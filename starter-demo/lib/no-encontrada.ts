import 'server-only';
import { notFound, permanentRedirect } from 'next/navigation';
import { conMedicion, pedirRedireccion, TAG_REDIRECCIONES } from './redirecciones';

type SP = Record<string, string | string[] | undefined>;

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
  if (r?.status === 301 && r.location !== ruta) {
    const q = new URLSearchParams();
    for (const [k, v] of Object.entries((await searchParams) ?? {})) for (const x of [v ?? []].flat()) q.append(k, x);
    permanentRedirect(conMedicion(r.location, q.toString()));
  }
  notFound();
}
