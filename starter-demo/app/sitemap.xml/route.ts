// El índice de los sitemaps: sólo los que tienen alguna dirección.
import { origenDelSitemap } from '@/lib/seo';
import { responderSitemap, SITEMAPS, xmlDeIndice } from '@/lib/sitemap';
import { datosDelSitemap, URLS } from '@/lib/sitemap-urls';

export const dynamic = 'force-dynamic';

export const GET = (req: Request) =>
  responderSitemap(async () => {
    const origen = origenDelSitemap(req);
    const datos = datosDelSitemap();
    // Si no se pudo saber, va igual: ese sitemap contesta 503 y se vuelve a pedir.
    const tienen = await Promise.all(SITEMAPS.map((s) => URLS[s](origen, datos).then((u) => u.length > 0, () => true)));
    return xmlDeIndice(origen, SITEMAPS.filter((_, i) => tienen[i]));
  });
