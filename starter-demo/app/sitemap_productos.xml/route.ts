// Los productos publicados con stock, con su foto y la fecha real de cambio.
import { hermes } from '@/lib/hermes';
import { ROUTES } from '@/lib/links';
import { origenDelSitemap } from '@/lib/seo';
import { responderSitemap, xmlDeUrls } from '@/lib/sitemap';

export const dynamic = 'force-dynamic';

export const GET = (req: Request) =>
  responderSitemap(async () => {
    const origen = origenDelSitemap(req);
    const { data } = await hermes.api.GET('/api/storefront/sitemap');
    return xmlDeUrls(
      data.products.map((p) => ({ loc: origen + ROUTES.product(p.slug.trim()), lastmod: p.updated_at, imagen: p.image })),
    );
  });
