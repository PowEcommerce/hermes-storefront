// Canonical, título, descripción y Open Graph de cada página.
import 'server-only';
import type { Metadata } from 'next';
import sanitizeHtml from 'sanitize-html';
import { getBrand } from './brand';
import { origenDe } from './urls';

/**
 * El dominio público de la tienda (`https://www.marca.com`), o null si no está
 * configurado: es mejor no poner canonical que apuntar a uno equivocado.
 *
 *  1. `CANONICAL_HOST`: el dominio definitivo. Con `hermes env set`, sirve
 *     desde ANTES de la salida (la provisoria ya apunta a él).
 *  2. `SITE_URL`, si no es una provisoria.
 *
 * NUNCA el host del pedido: lo puede escribir el visitante, y leerlo
 * (`headers()`) rompe las páginas estáticas (la home) al regenerarse.
 */
export function origenCanonico(): string | null {
  const origen = origenDe(process.env.CANONICAL_HOST) ?? origenDe(process.env.SITE_URL);
  avisarSiFalta(origen);
  return origen;
}

let avisado = false;
/** Una vez por proceso, en el log del build y de la tienda (`hermes logs`). */
function avisarSiFalta(origen: string | null) {
  const puesto = process.env.CANONICAL_HOST?.trim();
  if (avisado || process.env.NODE_ENV !== 'production' || (puesto ? origenDe(puesto) : origen)) return;
  avisado = true;
  console.error(
    puesto
      ? `[seo] CANONICAL_HOST="${puesto}" no sirve: tiene que ser el dominio definitivo (https://www.mimarca.com.ar), no una dirección provisoria.`
      : '[seo] Falta CANONICAL_HOST: las páginas salen sin canonical. Cargalo con `hermes env set CANONICAL_HOST=https://www.mimarca.com.ar`.',
  );
}

/**
 * Para robots.txt y los sitemaps, que necesitan URLs absolutas: el dominio
 * público o, si falta, la dirección por la que se pidió (`Host`, que es la que
 * enrutó el hosting; `X-Forwarded-Host` no, lo escribe cualquiera).
 */
export function origenDelSitemap(req: Request): string {
  const canonico = origenCanonico();
  if (canonico) return canonico;
  const host = req.headers.get('host') ?? 'localhost:3000';
  return `${/^(localhost|127\.)/.test(host) ? 'http' : 'https'}://${host}`;
}

/** Texto plano de un campo que puede traer HTML, cortado en una palabra. */
export function textoPlano(html: string | null | undefined, largo = 160): string {
  // Un espacio por tag, para que «<p>Uno</p><p>Dos</p>» no quede pegado. El
  // sanitizado decodifica los acentos (`&oacute;`) y deja escapado sólo esto.
  const t = sanitizeHtml((html ?? '').replace(/<(?=[a-z/])/gi, ' <'), { allowedTags: [], allowedAttributes: {} })
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&amp;/g, '&')
    .replace(/\s+/g, ' ')
    .trim();
  if (t.length <= largo) return t;
  return t.slice(0, largo + 1).replace(/\s+\S*$/, '');
}

export async function metadatos(p: {
  /** La ruta limpia de la página (sin filtros, orden, color ni medición). */
  ruta: string;
  titulo?: string | null;
  descripcion?: string | null;
  imagen?: string | null;
  noindex?: boolean;
}): Promise<Metadata> {
  const brand = await getBrand();
  const origen = origenCanonico();
  const url = origen ? `${origen}${p.ruta === '/' ? '/' : p.ruta}` : undefined;
  const titulo = p.titulo?.trim() || brand.name;
  // Un título que ya nombra a la marca se respeta tal cual lo cargaron.
  const completo = titulo.toLowerCase().includes(brand.name.toLowerCase()) ? titulo : `${titulo} | ${brand.name}`;
  const description = p.descripcion?.trim() || undefined;
  const imagen = p.imagen ?? brand.logo;
  return {
    title: { absolute: completo },
    description,
    ...(url ? { alternates: { canonical: url } } : {}),
    ...(p.noindex ? { robots: { index: false, follow: true } } : {}),
    openGraph: {
      title: completo,
      description,
      siteName: brand.name,
      locale: 'es_AR',
      type: 'website',
      ...(url ? { url } : {}),
      ...(imagen ? { images: [imagen] } : {}),
    },
    twitter: { card: p.imagen ? 'summary_large_image' : 'summary', title: completo, description, ...(imagen ? { images: [imagen] } : {}) },
  };
}
