// Los links que arman el carrito (mails, WhatsApp, CRM):
//   /carrito/armar?items=501:1,502:2           productos elegidos por la marca
//   /rails-api/v2/cart/recover?r=…             un carrito abandonado
//   /ordenes/:id/recuperar?r=…                 un pedido rechazado o cancelado
//
// El GET nunca toca el carrito: los antivirus de mail y las vistas previas de
// WhatsApp abren los links. La página lo pide desde el navegador, con una
// Server Action (app/carrito/actions.ts).
import 'server-only';
import type { GtmEvent } from '@hermesecommerce/storefront/gtm';
import { gtmAddToCartFrom } from '@hermesecommerce/storefront/gtm';
import { pedirALaApi } from './api-directa';
import { avisoDeLosProductos, avisoDelError, type Aviso, type ProductoDelLink } from './aviso-de-carrito';
import { conMedicion } from './redirecciones';

/** La cookie con el token de recupero, entre el link y la página (ver `redirigirAlRecupero`). */
export const RECUPERO_COOKIE = 'hermes_recupero';
const TIMEOUT_MS = 10_000;

export type Recupero = { tipo: 'carrito' | 'pedido'; r: string };

export type ResultadoDelLink =
  | { ok: true; aviso: Aviso | null; eventos: GtmEvent[]; cartToken: string | null }
  /** Falló la conexión o hay demasiados pedidos: se puede probar de nuevo. */
  | { ok: false; message: string };

interface Contexto {
  cartToken?: string;
  /** La IP de quien navega: sin ella la API contaría a toda la tienda junta. */
  ip?: string | null;
}

/** La forma de los tokens de recupero: `<marca>.<id>.<vence>.<firma>`. */
const TOKEN = /^[\w.~-]{10,512}$/;

export function leerRecupero(valor: string | undefined): Recupero | null {
  const [, tipo, r] = /^(carrito|pedido):(.+)$/.exec(valor ?? '') ?? [];
  return tipo && TOKEN.test(r) ? { tipo: tipo as Recupero['tipo'], r } : null;
}

const pedir = (ruta: string, init: RequestInit, { cartToken, ip }: Contexto): Promise<Response> =>
  pedirALaApi(
    `cart/${ruta}`,
    { ...init, cache: 'no-store', headers: cartToken ? { 'X-Cart-Token': cartToken } : {} },
    { ip, timeoutMs: TIMEOUT_MS },
  );

const FALLO = 'No pudimos armar tu carrito. Probá de nuevo.';
const falla = (message = FALLO): ResultadoDelLink => ({ ok: false, message });

/** Un POST que contesta qué pasó con cada producto. */
async function pedirProductos(ruta: string, cuerpo: Record<string, string>, ctx: Contexto): Promise<ResultadoDelLink> {
  let res: Response;
  let data: { code?: string; items?: ProductoDelLink[]; events?: Parameters<typeof gtmAddToCartFrom>[0][]; over_limit?: number } | null;
  try {
    res = await pedir(ruta, { method: 'POST', body: JSON.stringify(cuerpo) }, ctx);
    data = await res.json();
  } catch (e) {
    console.error(`[hermes] cart/${ruta}:`, e instanceof Error ? e.message : e);
    return falla();
  }
  if (res.status === 429) return falla('Hay mucha gente entrando a la vez. Esperá un momento y probá de nuevo.');
  const cartToken = res.headers.get('X-Cart-Token');
  if (res.ok && Array.isArray(data?.items))
    return {
      ok: true,
      aviso: avisoDeLosProductos(data.items, Number(data.over_limit) > 0),
      eventos: (data.events ?? []).map((e) => gtmAddToCartFrom(e)).filter((e): e is NonNullable<typeof e> => !!e),
      cartToken,
    };
  const aviso = avisoDelError(data?.code);
  if (aviso) return { ok: true, aviso, eventos: [], cartToken: null };
  console.error(`[hermes] cart/${ruta}: ${res.status}`);
  return falla();
}

/** `/carrito/armar`: los parámetros del link van como vinieron, los interpreta la API. */
export const armarCarrito = (link: { items?: string; skus?: string }, ctx: Contexto) =>
  pedirProductos('build', { ...(link.items ? { items: link.items } : {}), ...(link.skus ? { skus: link.skus } : {}) }, ctx);

export async function recuperarCarrito(recupero: Recupero | null, ctx: Contexto): Promise<ResultadoDelLink> {
  if (!recupero) return { ok: true, aviso: avisoDelError('link_invalido'), eventos: [], cartToken: null };
  if (recupero.tipo === 'pedido') return pedirProductos('recover_order', { r: recupero.r }, ctx);
  try {
    // Contesta 302 al carrito, haya copiado o no. Con un link vencido el
    // carrito queda como estaba; si no hay ninguno, hay que explicarlo.
    const res = await pedir(`recover?r=${encodeURIComponent(recupero.r)}`, { redirect: 'manual' }, ctx);
    if (res.status === 302) {
      const nada = !ctx.cartToken && (await res.json().catch(() => null))?.restored === 0;
      return { ok: true, aviso: nada ? avisoDelError('link_invalido') : null, eventos: [], cartToken: res.headers.get('X-Cart-Token') };
    }
    console.error(`[hermes] cart/recover: ${res.status}`);
  } catch (e) {
    console.error('[hermes] cart/recover:', e instanceof Error ? e.message : e);
  }
  return falla();
}

/**
 * El link de recupero → la página que lo recupera. El token va en una cookie
 * de 10 minutos y no en la URL: la página lleva Google Tag Manager, que manda
 * su dirección a terceros, y con ese token cualquiera arma ese carrito.
 */
export function redirigirAlRecupero(req: Request, tipo: Recupero['tipo']): Response {
  const url = new URL(req.url);
  const r = url.searchParams.get('r') ?? '';
  url.searchParams.delete('r');
  const headers = new Headers({
    Location: `/carrito/recuperar${url.search}`,
    'Cache-Control': 'private, no-store',
    'X-Robots-Tag': 'noindex',
  });
  const valor = `${tipo}:${r}`;
  const segura = process.env.NODE_ENV === 'production' ? '; Secure' : '';
  headers.append(
    'Set-Cookie',
    leerRecupero(valor)
      ? `${RECUPERO_COOKIE}=${encodeURIComponent(valor)}; Path=/carrito; Max-Age=600; HttpOnly; SameSite=Lax${segura}`
      : `${RECUPERO_COOKIE}=; Path=/carrito; Max-Age=0`,
  );
  return new Response(null, { status: 302, headers });
}

/** `/carrito` con los parámetros de medición del link. */
export function destinoDelLink(query: Record<string, string | string[] | undefined>): string {
  const q = new URLSearchParams();
  for (const [k, v] of Object.entries(query)) for (const x of [v ?? []].flat()) q.append(k, x);
  return conMedicion('/carrito', q.toString());
}
