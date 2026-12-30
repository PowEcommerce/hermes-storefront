// Los pedidos a la API que el SDK todavía no trae: las redirecciones
// (lib/redirecciones.ts) y los links que arman el carrito
// (lib/carrito-por-link.ts). Sin `server-only`: también lo usa el middleware.
import { DEFAULT_API_URL } from '@hermesecommerce/storefront';

interface Opciones {
  /** La IP de quien navega: sin ella, la API cuenta sus topes para toda la tienda junta. */
  ip?: string | null;
  /** Si la API tarda más que esto, es una falla. */
  timeoutMs: number;
}

/** `ruta`: lo que sigue a `/api/v2/`. Tira si no se pudo conectar. */
export async function pedirALaApi(ruta: string, init: RequestInit, { ip, timeoutMs }: Opciones): Promise<Response> {
  const env = (k: string) => process.env[k]?.trim() || undefined;
  // El hosting carga HERMES_API_URL terminada en /api; se recorta como en el SDK.
  const api = (env('HERMES_API_URL') ?? DEFAULT_API_URL).replace(/\/+$/, '').replace(/\/api$/, '');
  const publico = env('HERMES_PUBLIC_TOKEN');
  const privado = env('HERMES_PRIVATE_TOKEN');
  const tenant = env('HERMES_TENANT');

  const pedir = (conPrivado: boolean) => {
    const headers = new Headers(init.headers);
    headers.set('Accept', 'application/json');
    // Un Worker no manda User-Agent solo, y sin él el firewall de la API contesta 403.
    headers.set('User-Agent', 'hermes-tienda');
    if (init.body) headers.set('Content-Type', 'application/json');
    if (tenant) headers.set('X-Client-ID', tenant);
    if (conPrivado) {
      headers.set('X-Storefront-Private-Token', privado!);
      if (ip) headers.set('X-Visitor-IP', ip);
    } else if (publico) headers.set('X-Storefront-Token', publico);
    return fetch(`${api}/api/v2/${ruta}`, { ...init, headers, signal: AbortSignal.timeout(timeoutMs) });
  };

  // La API le cree la IP sólo a quien trae el token privado.
  const conPrivado = Boolean(privado && (ip || !publico));
  const res = await pedir(conPrivado);
  if (res.status !== 401 || !conPrivado || !publico) return res;
  // El privado está revocado: con el público anda igual, sin la IP.
  await res.body?.cancel();
  return pedir(false);
}

/** La IP de quien navega: la que pone Cloudflare o, en otro hosting, la de su proxy. */
export const ipDeLaVisita = (h: Pick<Headers, 'get'>): string | null =>
  h.get('cf-connecting-ip') ?? h.get('x-real-ip') ?? h.get('x-forwarded-for')?.split(',')[0]?.trim() ?? null;

/**
 * Lo que ningún slug lleva: `<`, `>`, `"`, caracteres de control, `../` o un punto
 * adelante. Es corta a propósito: hay productos con paréntesis, tildes sueltas o
 * apóstrofos, y si el firewall frena a la tienda entera no pueden pasar a «no existe».
 */
const RARA = /[<>"\p{Cc}]|\.\.\/|\/\./u;

const decodificar = (s: string) => {
  try {
    return decodeURIComponent(s);
  } catch {
    return s;
  }
};

/**
 * ¿La API no quiso ni mirar el pedido por la DIRECCIÓN que lleva (`/productos/<script>`,
 * `/productos/%00`)? Ahí no hay nada: es un 404, no una falla de la tienda.
 *
 * Un 403 por el token o la tienda es otra cosa y tiene que verse: la API lo
 * contesta en JSON, y el del firewall no. Y si el firewall rechaza una dirección
 * común, está frenando a la tienda entera: también es una falla. De `url` se mira
 * sólo la ruta: en la query van datos (`items?skus=`), no la dirección.
 */
export function direccionRechazada(res: Response, url: string): boolean {
  if (res.status === 414) return true; // Demasiado larga.
  if (res.status !== 400 && res.status !== 403) return false;
  if (res.status === 403 && /json/i.test(res.headers.get('content-type') ?? '')) return false;
  return RARA.test(decodificar(url.replace(/^https?:\/\/[^/]+/, '').split('?')[0]));
}
