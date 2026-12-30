import { describe, expect, it } from 'vitest';
import { caminoMasEspecifico, conProductos } from '../lib/arbol';
import { listadoJsonLd, migasJsonLd, organizacionJsonLd, preguntasJsonLd, productoJsonLd, serializar } from '../lib/jsonld';
import { textoDeRobots } from '../lib/robots';
import { responderSitemap, xmlDeIndice, xmlDeUrls } from '../lib/sitemap';

const O = 'https://www.marca.com';
const ARBOL = [
  { name: 'Mujer', slug: 'mujer', children: [{ name: 'Jeans', slug: 'jeans', children: [] }, { name: 'Vacía', slug: 'vacia' }] },
  { name: 'Sale', slug: 'sale', children: [] },
];

describe('JSON-LD', () => {
  const producto = { titulo: 'Remera', imagenes: ['https://x/1.jpg'], marca: 'Marca', url: `${O}/productos/remera`, precio: 1999.9, disponibilidad: 'InStock' as const };
  it('producto con oferta, y rating sólo si hay reseñas', () => {
    const d = productoJsonLd({ ...producto, sku: 'A1', rating: { average: 4.66, count: 3 } });
    expect(d).toMatchObject({
      '@type': 'Product',
      sku: 'A1',
      brand: { name: 'Marca' },
      aggregateRating: { ratingValue: 4.7, reviewCount: 3 },
      offers: { price: '1999.90', priceCurrency: 'ARS', availability: 'https://schema.org/InStock' },
    });
    const sin = productoJsonLd({ ...producto, precio: null, rating: { average: 0, count: 0 } });
    expect(sin).not.toHaveProperty('aggregateRating');
    expect(sin).not.toHaveProperty('offers');
  });
  it('migas: la última es la página misma', () => {
    const d = migasJsonLd([{ label: 'Inicio', href: '/' }, { label: 'Jeans' }], O, '/categorias/jeans')!;
    expect(d.itemListElement).toEqual([
      { '@type': 'ListItem', position: 1, name: 'Inicio', item: `${O}/` },
      { '@type': 'ListItem', position: 2, name: 'Jeans', item: `${O}/categorias/jeans` },
    ]);
  });
  it('listado: sin repetir producto, con la posición de la página', () => {
    const d = listadoJsonLd([{ slug: 'a', title: 'A' }, { slug: 'a', title: 'A' }, { slug: 'b', title: 'B' }], O, 12)!;
    expect((d.itemListElement as { position: number }[]).map((x) => x.position)).toEqual([13, 14]);
  });
  it('preguntas y organización', () => {
    expect(preguntasJsonLd([])).toBeNull();
    expect(organizacionJsonLd({ nombre: 'M', origen: null, redes: [null, 'x', 'https://ig'] })).toEqual({
      '@context': 'https://schema.org',
      '@type': 'Organization',
      name: 'M',
      sameAs: ['https://ig'],
    });
  });
  it('un </script> en un título no cierra el tag', () => {
    expect(serializar({ name: '</script><b>' })).not.toContain('<');
  });
});

describe('árbol de categorías', () => {
  it('la más profunda del menú', () => {
    expect(caminoMasEspecifico(ARBOL, ['sale', 'jeans']).map((c) => c.slug)).toEqual(['mujer', 'jeans']);
    expect(caminoMasEspecifico(ARBOL, ['no'])).toEqual([]);
  });
  it('al sitemap van las que tienen productos, propios o de una hija', () => {
    expect(conProductos(ARBOL, new Map([['jeans', 3]])).sort()).toEqual(['jeans', 'mujer']);
  });
});

describe('robots y sitemap', () => {
  it('robots: sin reglas contra bots de IA ni Disallow total, y con el sitemap absoluto', () => {
    const t = textoDeRobots(O);
    expect(t.match(/User-agent/g)).toHaveLength(1);
    expect(t).not.toMatch(/Disallow: \/$/m);
    for (const r of ['/carrito', '/checkout', '/cuenta', '/buscar', '/home/preview', '/categoria/preview']) expect(t.split('\n')).toContain(`Disallow: ${r}`);
    expect(t).toContain(`Sitemap: ${O}/sitemap.xml`);
    expect(t).not.toContain('#');
    expect(textoDeRobots(O, false)).toMatch(/^# Falta configurar CANONICAL_HOST/);
  });
  it('XML: escapado y sin fechas inventadas', () => {
    const x = xmlDeUrls([{ loc: `${O}/a?b=1&c=2`, lastmod: '1970-01-01T00:00:00.000Z', imagen: 'https://x/1.jpg' }]);
    expect(x).toContain('b=1&amp;c=2');
    expect(x).not.toContain('lastmod');
    expect(xmlDeIndice(O).match(/<sitemap>/g)).toHaveLength(3);
  });
  it('sin direcciones no hay XML', () => expect(xmlDeUrls([])).toBeNull());
  it('si no se pudo leer: 503, nunca un XML vacío', async () => {
    const e = console.error;
    console.error = () => {};
    const r = await responderSitemap(() => Promise.reject(new Error('x')));
    console.error = e;
    expect([r.status, r.headers.get('cache-control')]).toEqual([503, 'no-store']);
  });
});
