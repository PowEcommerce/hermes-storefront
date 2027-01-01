// Redirecciones de URLs viejas: las que carga la marca en el backoffice (app
// «Redirecciones») y las de un sitio anterior en VTEX. Se consultan SÓLO cuando
// la página no existe, antes de dar 404:
//   - en el middleware, para las rutas que la tienda no tiene (/slug/p);
//   - en la página, para un producto o una categoría que no existe más.
// Sin `server-only`: lo usa el middleware (edge).
import { direccionRechazada, pedirALaApi } from './api-directa';
import { rutaSegura } from './urls';

export const TAG_REDIRECCIONES = 'redirects';

export type Redireccion = { status: 301; location: string } | { status: 410 };

const TIMEOUT_MS = 2500;
/** Cuánto vive una respuesta en el borde: un cambio de la marca tarda, como mucho, esto. */
export const TTL_SEGUNDOS = 300;

/**
 * Qué hacer con una URL que no existe. null = 404. Una falla de la API TIRA:
 * no es un «no existe», y el que llama no la puede responder como un 404.
 * `visitante`: su IP, para que Hermes cuente el tope por persona y no a toda
 * la tienda junta (sólo se cree con el token privado).
 */
export async function pedirRedireccion(url: string, init: RequestInit = {}, visitante?: string | null): Promise<Redireccion | null> {
  const res = await pedir(`resolve?url=${encodeURIComponent(url)}`, init, visitante);
  // Lo que hay que mirar es la dirección visitada, que acá viaja en un parámetro.
  return direccionRechazada(res, url) ? null : leerRedireccion(await leer(res, 'resolve'));
}

export async function pedirBajas(): Promise<string[]> {
  const { paths } = (await leer(await pedir('gone', { cache: 'no-store' }), 'gone')) as { paths?: unknown };
  if (!Array.isArray(paths)) throw new Error('redirects/gone → respuesta sin `paths`');
  return paths.filter((p): p is string => typeof p === 'string');
}

const pedir = (ruta: string, init: RequestInit, ip?: string | null) =>
  pedirALaApi(`redirects/${ruta}`, init, { ip, timeoutMs: TIMEOUT_MS });

async function leer(res: Response, que: string): Promise<unknown> {
  if (!res.ok) throw new Error(`redirects/${que} → ${res.status}`);
  return res.json();
}

/** Una respuesta de la API, guardada `TTL_SEGUNDOS` en la Cache API de Cloudflare. Una falla no se guarda. */
export async function conCacheDelBorde<T>(clave: string, pedirla: () => Promise<T>): Promise<T> {
  const cache = await abrirCache();
  // Host ficticio: es sólo la clave.
  const k = new Request(`https://redirecciones.invalid/?u=${encodeURIComponent(clave)}`);
  // Una caché que falla no puede tirar abajo la página: se consulta de nuevo.
  const guardada = await cache?.match(k).catch(() => undefined);
  if (guardada) return (await guardada.json()) as T;
  const r = await pedirla();
  await cache?.put(k, new Response(JSON.stringify(r), { headers: { 'Cache-Control': `max-age=${TTL_SEGUNDOS}` } })).catch(() => undefined);
  return r;
}

/** En `next dev` no existe: se consulta siempre. */
async function abrirCache(): Promise<Cache | null> {
  try {
    return typeof caches === 'undefined' ? null : await caches.open('redirecciones');
  } catch {
    return null;
  }
}

export function leerRedireccion(cuerpo: unknown): Redireccion | null {
  const r = (cuerpo as { redirect?: { status?: unknown; location?: unknown } | null } | null)?.redirect;
  // Sólo un `redirect: null` explícito es «no hay redirección».
  if (r === undefined) throw new Error('redirects/resolve → respuesta sin `redirect`');
  if (!r) return null;
  if (r.status === 410) return { status: 410 };
  const location = rutaSegura(r.location);
  return location ? { status: 301, location } : null;
}

/** Los parámetros de medición: no cambian qué página es, pero el destino los tiene que recibir. */
const MEDICION = /^(utm_|gad_|mc_|hsa_|pk_|mtm_)|^(gclid|gbraid|wbraid|dclid|gclsrc|fbclid|msclkid|ttclid|igshid|epik|srsltid|_ga|_gl)$/i;
/** Los que suman solos VTEX (`skuId`) y Next (`_rsc`): no se consultan ni se pasan. */
const DE_MAS = /^(skuid|idsku|_rsc)$/i;

/** ¿Hay algo en la query que pueda cambiar la página (un filtro, el orden)? */
export const cambiaLaPagina = (search: string): boolean =>
  [...new URLSearchParams(search).keys()].some((k) => !MEDICION.test(k) && !DE_MAS.test(k));

/** ¿La visita trae los parámetros de una campaña? */
export const tieneMedicion = (search: string): boolean => [...new URLSearchParams(search).keys()].some((k) => MEDICION.test(k));

/** La URL que se consulta: sin medición ni skuId, para que la caché sirva. */
export function urlAConsultar(ruta: string, search: string): string {
  const q = new URLSearchParams(search);
  for (const k of [...new Set(q.keys())]) if (MEDICION.test(k) || DE_MAS.test(k)) q.delete(k);
  q.sort();
  const s = q.toString();
  const r = ruta.replace(/(.)\/+$/, '$1').toLowerCase();
  return s ? `${r}?${s}` : r;
}

/** El destino con los parámetros de medición del pedido: sin ellos se pierde de qué campaña vino la visita. */
export function conMedicion(location: string, search: string): string {
  const [ruta, propia = ''] = location.split(/\?(.*)/s);
  const ya = new URLSearchParams(propia);
  const extra = new URLSearchParams();
  for (const [k, v] of new URLSearchParams(search)) if (MEDICION.test(k) && !ya.has(k)) extra.append(k, v);
  const q = [propia, extra.toString()].filter(Boolean).join('&');
  return q ? `${ruta}?${q}` : ruta;
}

/** ¿Este parámetro es de medición, o lo suma solo otro sistema? No es un filtro ni cambia la página. */
export const esDeMedicion = (clave: string) => MEDICION.test(clave) || DE_MAS.test(clave);
