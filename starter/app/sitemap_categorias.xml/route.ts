// Las categorías con productos.
import { origenDelSitemap } from '@/lib/seo';
import { responderSitemap, xmlDeUrls } from '@/lib/sitemap';
import { URLS } from '@/lib/sitemap-urls';

export const dynamic = 'force-dynamic';

export const GET = (req: Request) => responderSitemap(async () => xmlDeUrls(await URLS['/sitemap_categorias.xml'](origenDelSitemap(req))));
