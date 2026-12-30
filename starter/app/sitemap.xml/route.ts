import { origenDelSitemap } from '@/lib/seo';
import { responderSitemap, xmlDeIndice } from '@/lib/sitemap';

export const dynamic = 'force-dynamic';

export const GET = (req: Request) => responderSitemap(async () => xmlDeIndice(origenDelSitemap(req)));
