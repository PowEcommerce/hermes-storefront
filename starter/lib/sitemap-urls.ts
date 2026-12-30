// Qué direcciones lleva cada sitemap. Lo usan sus rutas (app/sitemap_*.xml) y el
// índice, que sólo enlaza a los que tienen alguna.
import 'server-only';
import { conProductos } from './arbol';
import type { NodoDeCategoria } from './categorias';
import { rutaDeEstatica } from './estaticas';
import { hermes } from './hermes';
import { ROUTES } from './links';
import type { NombreDeSitemap, UrlDeSitemap } from './sitemap';

/** Con miles de productos tarda más que una página, y nadie lo está mirando. */
const ESPERA_MS = 20_000;
const datosDelSitemap = async () => (await hermes.api.GET('/api/storefront/sitemap', { signal: AbortSignal.timeout(ESPERA_MS) })).data;

export const URLS: Record<NombreDeSitemap, (origen: string) => Promise<UrlDeSitemap[]>> = {
  /**
   * Las categorías del menú que tienen productos. Una vacía responde 200 con
   * noindex (vuelve con la temporada), así que no va.
   */
  '/sitemap_categorias.xml': async (origen) => {
    const [data, menu] = await Promise.all([datosDelSitemap(), hermes.catalog.categories()]);
    const datos = new Map(data.categories.map((c) => [c.slug, c]));
    const slugs = conProductos(menu.categories as NodoDeCategoria[], new Map(data.categories.map((c) => [c.slug, c.products_count])));
    return slugs.map((s) => ({ loc: origen + ROUTES.category(s), lastmod: datos.get(s)?.updated_at }));
  },

  /** Los productos publicados con stock, con su foto y la fecha real de cambio. */
  '/sitemap_productos.xml': async (origen) =>
    (await datosDelSitemap()).products.map((p) => ({ loc: origen + ROUTES.product(p.slug), lastmod: p.updated_at, imagen: p.image })),

  /** La home, las páginas del backoffice (/info) y las landings (/pages). */
  '/sitemap_informacion.xml': async (origen) => {
    const [data, { landings }] = await Promise.all([datosDelSitemap(), hermes.content.landings()]);
    return [
      { loc: `${origen}/` },
      ...data.statics.map((s) => ({ loc: origen + rutaDeEstatica(s.slug), lastmod: s.updated_at })),
      ...landings.flatMap((l) => (l.slug ? [{ loc: origen + ROUTES.landing(l.slug) }] : [])),
    ];
  },
};
