// Los sitemaps: XML puro (los datos los trae lib/sitemap-urls.ts).
// Mismos nombres de archivo que las demás tiendas de Hermes.

export const SITEMAPS = ['/sitemap_categorias.xml', '/sitemap_productos.xml', '/sitemap_informacion.xml'] as const;
export type NombreDeSitemap = (typeof SITEMAPS)[number];

export interface UrlDeSitemap {
  loc: string;
  /** Sólo la fecha real del último cambio: una inventada hace que Google las ignore todas. */
  lastmod?: string | null;
  imagen?: string | null;
}

const CABECERA = '<?xml version="1.0" encoding="UTF-8"?>\n';
const escapar = (s: string) =>
  s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/'/g, '&apos;');

/** Una fecha ISO válida y posterior a 1970 (el «sin dato» de la API). */
const fecha = (f: string | null | undefined) => (f && Date.parse(f) > 0 ? f : null);

/** null si no hay ninguna: un `<urlset>` sin direcciones no es un sitemap válido. */
export function xmlDeUrls(urls: UrlDeSitemap[]): string | null {
  if (!urls.length) return null;
  const cuerpo = urls.slice(0, 50_000).map((u) => {
    const mod = fecha(u.lastmod);
    return `<url><loc>${escapar(u.loc)}</loc>${mod ? `<lastmod>${escapar(mod)}</lastmod>` : ''}${
      u.imagen ? `<image:image><image:loc>${escapar(u.imagen)}</image:loc></image:image>` : ''
    }</url>`;
  });
  return `${CABECERA}<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9" xmlns:image="http://www.google.com/schemas/sitemap-image/1.1">\n${cuerpo.join('\n')}\n</urlset>\n`;
}

export const xmlDeIndice = (origen: string, sitemaps: readonly NombreDeSitemap[] = SITEMAPS) =>
  `${CABECERA}<sitemapindex xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${sitemaps.map(
    (s) => `<sitemap><loc>${escapar(origen + s)}</loc></sitemap>`,
  ).join('\n')}\n</sitemapindex>\n`;

/**
 * La respuesta de un sitemap. Sin direcciones, 404 (y el índice no lo enlaza).
 * Si no se pudieron leer los datos, 503: un XML vacío le diría a Google que la
 * tienda no tiene páginas.
 */
export async function responderSitemap(armar: () => Promise<string | null>): Promise<Response> {
  try {
    const xml = await armar();
    if (!xml) return new Response('Sin direcciones por ahora\n', { status: 404, headers: { 'Cache-Control': 'no-store' } });
    return new Response(xml, {
      headers: {
        'Content-Type': 'application/xml; charset=utf-8',
        'Cache-Control': 'public, max-age=0, s-maxage=3600, stale-while-revalidate=86400',
      },
    });
  } catch (e) {
    console.error('[hermes] sitemap:', e instanceof Error ? e.message : e);
    return new Response('Sitemap no disponible\n', {
      status: 503,
      headers: { 'Cache-Control': 'no-store', 'Retry-After': '300' },
    });
  }
}
