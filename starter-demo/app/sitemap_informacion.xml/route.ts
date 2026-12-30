// La home, las páginas del backoffice (/info) y las landings (/pages).
import { rutaDeEstatica } from '@/lib/estaticas';
import { hermes } from '@/lib/hermes';
import { ROUTES } from '@/lib/links';
import { origenDelSitemap } from '@/lib/seo';
import { responderSitemap, xmlDeUrls } from '@/lib/sitemap';

export const dynamic = 'force-dynamic';

export const GET = (req: Request) =>
  responderSitemap(async () => {
    const origen = origenDelSitemap(req);
    const [{ data }, { landings }] = await Promise.all([
      hermes.api.GET('/api/storefront/sitemap'),
      hermes.content.landings(),
    ]);
    return xmlDeUrls([
      { loc: `${origen}/` },
      ...data.statics.map((s) => ({ loc: origen + rutaDeEstatica(s.slug), lastmod: s.updated_at })),
      ...landings.flatMap((l) => (l.slug ? [{ loc: origen + ROUTES.landing(l.slug) }] : [])),
    ]);
  });
