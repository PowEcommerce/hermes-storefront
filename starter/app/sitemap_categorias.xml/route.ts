// Las categorías del menú que tienen productos. Una vacía responde 200 con
// noindex (vuelve con la temporada), así que no va.
import { conProductos } from '@/lib/arbol';
import type { NodoDeCategoria } from '@/lib/categorias';
import { hermes } from '@/lib/hermes';
import { ROUTES } from '@/lib/links';
import { origenDelSitemap } from '@/lib/seo';
import { responderSitemap, xmlDeUrls } from '@/lib/sitemap';

export const dynamic = 'force-dynamic';

export const GET = (req: Request) =>
  responderSitemap(async () => {
    const origen = origenDelSitemap(req);
    const [{ data }, menu] = await Promise.all([
      hermes.api.GET('/api/storefront/sitemap'),
      hermes.catalog.categories(),
    ]);
    const datos = new Map(data.categories.map((c) => [c.slug, c]));
    const slugs = conProductos(menu.categories as NodoDeCategoria[], new Map(data.categories.map((c) => [c.slug, c.products_count])));
    return xmlDeUrls(slugs.map((s) => ({ loc: origen + ROUTES.category(s), lastmod: datos.get(s)?.updated_at })));
  });
