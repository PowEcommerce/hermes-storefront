// Datos estructurados (schema.org). Funciones puras; los dibuja
// components/JsonLd.tsx en el HTML del server. Regla de Google: lo que dice el
// JSON-LD se tiene que ver en la página.
import { ROUTES } from './links';

export interface Miga {
  label: string;
  href?: string;
}
type Nodo = Record<string, unknown>;
const conContexto = (n: Nodo): Nodo => ({ '@context': 'https://schema.org', ...n });

/** Serializado para un <script>: un título con `</script>` no puede cerrar el tag. */
export const serializar = (n: Nodo) => JSON.stringify(n).replace(/</g, '\\u003c');

export function migasJsonLd(migas: Miga[], origen: string | null, ruta: string): Nodo | null {
  if (migas.length < 2) return null;
  return conContexto({
    '@type': 'BreadcrumbList',
    itemListElement: migas.map((m, i) => ({
      '@type': 'ListItem',
      position: i + 1,
      name: m.label,
      ...(origen ? { item: `${origen}${m.href ?? ruta}` } : {}),
    })),
  });
}

export function organizacionJsonLd(o: {
  nombre: string;
  origen: string | null;
  logo?: string | null;
  telefono?: string | null;
  redes?: (string | null | undefined)[];
}): Nodo {
  const sameAs = (o.redes ?? []).filter((u): u is string => /^https?:\/\//.test(u ?? ''));
  return conContexto({
    '@type': 'Organization',
    name: o.nombre,
    ...(o.origen ? { '@id': `${o.origen}/#organization`, url: `${o.origen}/` } : {}),
    ...(o.logo ? { logo: o.logo } : {}),
    ...(o.telefono?.trim() ? { telephone: o.telefono.trim() } : {}),
    ...(sameAs.length ? { sameAs } : {}),
  });
}

export function sitioJsonLd(nombre: string, origen: string | null): Nodo | null {
  if (!origen) return null;
  return conContexto({
    '@type': 'WebSite',
    '@id': `${origen}/#website`,
    name: nombre,
    url: `${origen}/`,
    inLanguage: 'es-AR',
    publisher: { '@id': `${origen}/#organization` },
  });
}

export function productoJsonLd(p: {
  titulo: string;
  descripcion?: string;
  sku?: string | null;
  imagenes: string[];
  marca: string;
  url: string | null;
  /** El precio que se ve en la ficha (el más bajo, si dice «desde»). */
  precio: number | null;
  disponibilidad: 'InStock' | 'OutOfStock' | 'PreOrder';
  rating?: { average: number; count: number } | null;
}): Nodo {
  return conContexto({
    '@type': 'Product',
    name: p.titulo,
    ...(p.descripcion ? { description: p.descripcion } : {}),
    ...(p.sku ? { sku: p.sku } : {}),
    ...(p.imagenes.length ? { image: p.imagenes } : {}),
    brand: { '@type': 'Brand', name: p.marca },
    ...(p.rating && p.rating.count > 0
      ? {
          aggregateRating: {
            '@type': 'AggregateRating',
            ratingValue: Number(p.rating.average.toFixed(1)),
            reviewCount: p.rating.count,
          },
        }
      : {}),
    ...(p.precio !== null && p.precio > 0
      ? {
          offers: {
            '@type': 'Offer',
            price: p.precio.toFixed(2),
            priceCurrency: 'ARS',
            availability: `https://schema.org/${p.disponibilidad}`,
            itemCondition: 'https://schema.org/NewCondition',
            ...(p.url ? { url: p.url } : {}),
          },
        }
      : {}),
  });
}

/** Los productos del listado, en orden. `desde` = cuántos hay en las páginas anteriores. */
export function listadoJsonLd(
  productos: { slug: string; title: string }[],
  origen: string | null,
  desde: number,
): Nodo | null {
  if (!origen || !productos.length) return null;
  const vistos = new Set<string>();
  const unicos = productos.filter((p) => !vistos.has(p.slug) && vistos.add(p.slug));
  return conContexto({
    '@type': 'ItemList',
    itemListElement: unicos.map((p, i) => ({
      '@type': 'ListItem',
      position: desde + i + 1,
      name: p.title,
      url: origen + ROUTES.product(p.slug),
    })),
  });
}

export function preguntasJsonLd(faqs: { question: string; answer: string }[]): Nodo | null {
  if (!faqs.length) return null;
  return conContexto({
    '@type': 'FAQPage',
    mainEntity: faqs.map((f) => ({
      '@type': 'Question',
      name: f.question,
      acceptedAnswer: { '@type': 'Answer', text: f.answer },
    })),
  });
}
