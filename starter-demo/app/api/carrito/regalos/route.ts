// Los «Productos para regalar» del carrito. Los pide el navegador, y sólo si el
// carrito dice que la app está prendida: así una demora o una falla de este
// pedido no frena la página ni los cambios de cantidad.
import { hermes } from '@/lib/hermes';
import { leerCarrito } from '@/lib/cookies';
import { detalleDeError } from '@/lib/errors';
import { linkOptions } from '@/lib/links';
import { leerProductosParaRegalar, type ProductosParaRegalar } from '@/lib/para-regalar';
import { sanitizarHtml } from '@/lib/sanitize';

export const dynamic = 'force-dynamic';

const TIMEOUT_MS = 4_000;
/** Va por el cliente genérico: el SDK que instala la tienda puede no conocerla (`cart.giftProducts`). */
const RUTA = '/api/v2/cart/gift_products' as '/api/v2/cart/recommended';

const responder = (datos: ProductosParaRegalar | null) => Response.json(datos, { headers: { 'Cache-Control': 'private, no-store' } });

export async function GET() {
  const token = await leerCarrito();
  if (!token) return responder(null);
  try {
    const { data } = await hermes.api.GET(RUTA, {
      headers: { 'X-Cart-Token': token },
      signal: AbortSignal.timeout(TIMEOUT_MS),
      fetchOptions: { cache: 'no-store' },
    });
    const datos = leerProductosParaRegalar(data);
    return responder(
      datos && { ...datos, products: datos.products.map((p) => ({ ...p, description: sanitizarHtml(p.description, linkOptions()) })) },
    );
  } catch (e) {
    console.error('[hermes] productos para regalar:', detalleDeError(e));
    return responder(null);
  }
}
