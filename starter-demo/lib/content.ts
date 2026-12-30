// Contenido de la marca (page blocks): la home y las landings que se arman en
// el backoffice. Los datos vienen de `hermes.content.*` (cacheados por tags
// `home-page-blocks` / `landings` / `landing-<slug>`, que Hermes purga al
// guardar) y se normalizan con los helpers del SDK.
import 'server-only';
import { cache } from 'react';
import {
  collectPageSkus,
  normalizePageBlocks,
  resolveHref,
  type NormalizedPageBlocks,
  type PbType,
  type SkuProduct,
} from '@hermesecommerce/storefront';
import { productosDeLosCanvas } from './canvas';
import { cardFromListado, type ProductCardData } from './catalog';
import { hermes } from './hermes';
import { detalleDeError, esNoEncontrado, esPasajero } from './errors';
import { franjaDe, franjaVacia, hayDisenos, type Franja } from './franja';
import { ROUTES, linkOptions } from './links';
import { versionDeLaRespuesta, type VersionEnPreview } from './preview';
import { skusDeLosLooks } from './shop-the-look';
import { slugDe } from './urls';

export { ROUTES, brandHosts, linkOptions } from './links';

/** ¿Atiende visitas? En el build y en desarrollo no: ahí la home sale aunque la API no conteste. */
const publicada = () => process.env.NODE_ENV === 'production' && process.env.NEXT_PHASE !== 'phase-production-build';

/**
 * Bloques de la home ya normalizados. Sin bloques → secciones vacías. En la
 * tienda publicada, una API que no contesta TIRA: la home de respaldo quedaría
 * guardada en lugar de la que armó la marca.
 */
export const getHomeBlocks = cache(async (pbType?: PbType): Promise<NormalizedPageBlocks> => {
  try {
    return normalizePageBlocks(await hermes.content.home({ pbType }), linkOptions());
  } catch (e) {
    if (publicada() && esPasajero(e)) throw e;
    console.error('[hermes] page blocks de la home:', detalleDeError(e));
    return { sections: [], blocks: [] };
  }
});

/**
 * Los bloques para la vista previa del editor de inicio (`/home/preview`):
 * SIN caché (lo que se acaba de guardar en el admin se tiene que ver en el
 * próximo reload del iframe) y, con `homeVersionToken`, los de esa versión.
 * Un error se tira: la página muestra «no se pudo cargar».
 */
export async function getHomePreview(
  pbType: PbType | undefined,
  homeVersionToken: string | undefined,
): Promise<{ page: NormalizedPageBlocks; version?: VersionEnPreview }> {
  const res = await hermes.content.home({ pbType, homeVersionToken }, { fetchOptions: { cache: 'no-store' } });
  return {
    page: normalizePageBlocks(res, linkOptions()),
    version: versionDeLaRespuesta((res as { preview?: unknown }).preview, homeVersionToken),
  };
}

/** Una landing con sus bloques normalizados; null si no existe (un 5xx se tira: no cachear un 404 falso). */
export const getLanding = cache(async (slug: string) => {
  const landing = await hermes.content.landing(slug);
  if (!landing) return null;
  // Despublicada con «destino al despublicar»: Hermes contesta 200 con `redirect` y sin bloques.
  const { redirect } = landing as { redirect?: { to?: unknown } }; // el tipo del SDK 0.7.0 no lo trae
  if (redirect) return { redirect };
  return { ...landing, blocks: normalizePageBlocks(landing, linkOptions()) };
});

/** A dónde va una landing despublicada, o null si no tiene destino (o es ella misma). */
export function destinoDeLanding(landing: Awaited<ReturnType<typeof getLanding>>, slug: string): string | null {
  const to = landing && 'redirect' in landing ? landing.redirect?.to : null;
  const href = typeof to === 'string' ? resolveHref(to, linkOptions())?.href : null;
  return href && slugDe(href.split(/[?#]/)[0]) !== slugDe(ROUTES.landing(slug)) ? href : null;
}

// El SDK (0.7.0) todavía no trae estos dos pedidos: van por el cliente genérico,
// con los tags y la vigencia a mano. Cuando los sume, usar los suyos.
const pedirBloques = async (path: string, params: Record<string, string>, fetchOptions: RequestInit & { next?: object }): Promise<unknown> => {
  const pedir = hermes.api.GET as unknown as (path: string, o: object) => Promise<{ data: unknown }>;
  return (await pedir(path, { path: params, fetchOptions, signal: AbortSignal.timeout(ESPERA_DE_LOS_BLOQUES_MS) })).data;
};

/** Cuánto se esperan los bloques de una categoría: la página sale sin ellos antes que no salir. */
const ESPERA_DE_LOS_BLOQUES_MS = 4000;

/**
 * Los bloques que van arriba y abajo de los productos de una categoría: los de
 * su diseño o, si no tiene, los de la plantilla general. NUNCA tira. Hermes
 * purga `category-<slug>` al cambiar su diseño y `category-page-blocks` al
 * cambiar la plantilla; publicar el primero purga la configuración.
 */
export const getBloquesDeCategoria = cache(async (slug: string): Promise<Franja> => {
  try {
    if (!hayDisenos(await hermes.config.get())) return franjaVacia();
    const next = { revalidate: 300, tags: [`category-${slug}`, 'category-page-blocks'] };
    return franjaDe(await pedirBloques('/api/v2/pages/category/{slug}/page_blocks', { slug }, { next }), linkOptions());
  } catch (e) {
    console.error(`[hermes] bloques de la categoría ${slug}:`, detalleDeError(e));
    return franjaVacia();
  }
});

/**
 * El borrador de un diseño, para la vista previa del editor de categorías
 * (`/categoria/preview`): sin caché. null si el token venció o es de otra marca.
 */
export async function getPreviewDeCategoria(token: string): Promise<{ slug: string; franja: Franja } | null> {
  try {
    const r = await pedirBloques('/api/v2/pages/category-preview/{token}', { token }, { cache: 'no-store' });
    const slug = (r as { category_slug?: unknown } | null)?.category_slug;
    return typeof slug === 'string' && slug ? { slug, franja: franjaDe(r, linkOptions()) } : null;
  } catch (e) {
    if (esNoEncontrado(e)) return null;
    throw e;
  }
}

/** Tope de SKUs por pedido de `items?skus=`. */
const MAX_SKUS = 100;

/**
 * Las tarjetas de TODOS los carruseles de SKUs de la página (y de los productos
 * elegidos a mano en un «Armá tu bloque» o un «Shop the Look») en un solo pedido, en tandas de 100
 * si hiciera falta. Cada bloque toma las suyas con `matchSkuRecords`. Si el
 * endpoint falla, los carruseles no se dibujan y la página sigue.
 */
export async function productsForBlocks(page: NormalizedPageBlocks): Promise<SkuProduct[]> {
  const skus = [...new Set([...collectPageSkus(page.blocks), ...productosDeLosCanvas(page.blocks).skus, ...skusDeLosLooks(page.blocks)])];
  if (!skus.length) return [];
  const tandas: string[][] = [];
  for (let i = 0; i < skus.length; i += MAX_SKUS) tandas.push(skus.slice(i, i + MAX_SKUS));
  try {
    const res = await Promise.all(tandas.map((t) => hermes.catalog.bySkus(t)));
    // Un record vacío rompería el dibujo de todos los carruseles.
    return res.flatMap((r) => r.records ?? []).filter((r) => r != null);
  } catch (e) {
    console.error('[hermes] productos de los carruseles (items?skus=):', detalleDeError(e));
    return [];
  }
}

/** Cuántas categorías se piden a la vez. */
const CATEGORIAS_A_LA_VEZ = 6;

/** Cuánto se espera a cada una: la página sale sin esos productos antes que no salir. */
const ESPERA_POR_CATEGORIA_MS = 3000;

/** Las tarjetas de cada categoría que muestra un «Armá tu bloque», por slug. */
export type ProductsByCategory = Readonly<Record<string, readonly ProductCardData[]>>;

/**
 * Los productos de las categorías elegidas en los «Armá tu bloque» de la página:
 * un pedido por categoría (no por pieza), de a `CATEGORIAS_A_LA_VEZ`. Sin ninguna,
 * no pide nada. La que falla o no contesta a tiempo queda vacía y la página sigue.
 */
export async function categoryProductsForBlocks(page: NormalizedPageBlocks): Promise<ProductsByCategory> {
  const categorias = [...productosDeLosCanvas(page.blocks).categorias];
  const tarjetas: [string, ProductCardData[]][] = [];
  for (let i = 0; i < categorias.length; i += CATEGORIAS_A_LA_VEZ)
    tarjetas.push(...(await Promise.all(categorias.slice(i, i + CATEGORIAS_A_LA_VEZ).map(tarjetasDeCategoria))));
  return Object.fromEntries(tarjetas);
}

async function tarjetasDeCategoria([category, limit]: [string, number]): Promise<[string, ProductCardData[]]> {
  try {
    const { items } = await hermes.catalog.products(
      { category, limit },
      { signal: AbortSignal.timeout(ESPERA_POR_CATEGORIA_MS) },
    );
    // Un producto vacío o sin variante se saltea: los demás salen igual.
    return [category, (items ?? []).filter((p) => p?.variant).map(cardFromListado)];
  } catch (e) {
    console.error(`[hermes] productos de la categoría ${category}:`, detalleDeError(e));
    return [category, []];
  }
}
