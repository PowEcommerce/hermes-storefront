// Los productos publicados con stock.
import { origenDelSitemap } from '@/lib/seo';
import { responderSitemap, xmlDeUrls } from '@/lib/sitemap';
import { URLS } from '@/lib/sitemap-urls';

export const dynamic = 'force-dynamic';

export const GET = (req: Request) => responderSitemap(async () => xmlDeUrls(await URLS['/sitemap_productos.xml'](origenDelSitemap(req))));
