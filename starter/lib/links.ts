// Links del backoffice → links de esta tienda. Sin imports de servidor: lo
// usan los bloques, el sanitizado del HTML y los tests.
import type { ResolveHrefOptions, StorefrontRoutes } from '@hermesecommerce/storefront';

/** Las rutas de esta tienda (si renombrás las carpetas de app/, cambialas acá). */
export const ROUTES = {
  category: (slug: string) => `/categorias/${encodeURIComponent(slug)}`,
  product: (slug: string) => `/productos/${encodeURIComponent(slug)}`,
  landing: (slug: string) => `/pages/${encodeURIComponent(slug)}`,
  home: '/',
} satisfies StorefrontRoutes;

/**
 * Los dominios propios de la marca: un link del backoffice a uno de ellos
 * (`https://www.mimarca.com.ar/categorias/x`) se abre dentro de esta tienda.
 * `HERMES_BRAND_HOSTS` (separados por coma) + los de `SITE_URL` y `CANONICAL_HOST`.
 */
export function brandHosts(env: Record<string, string | undefined> = process.env): string[] {
  const hosts = (env.HERMES_BRAND_HOSTS ?? '')
    .split(',')
    .map((h) => h.trim())
    .filter(Boolean);
  if (env.SITE_URL) hosts.push(env.SITE_URL);
  if (env.CANONICAL_HOST) hosts.push(env.CANONICAL_HOST);
  return hosts;
}

export const linkOptions = (): ResolveHrefOptions => ({ brandHosts: brandHosts(), routes: ROUTES });

/** Un teléfono o un mail no son una página: se abren en el lugar, no en otra pestaña. */
export const esContacto = (href: string): boolean => /^(tel|mailto):/i.test(href);
