// Las fotos salen del CDN en los tamaños fijos de la plataforma, y nadie inventa otros.
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { prerenderToNodeStream } from 'react-dom/static';
import { text } from 'node:stream/consumers';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { fotoSrcSet } from '@hermesecommerce/storefront/fotos';
import { ProductCard } from '../components/ProductCard';
import type { ProductCardData } from '../lib/catalog';
import { SIZES, sizesDeBloque } from '../lib/fotos';

vi.mock('server-only', () => ({}));

const RAIZ = join(__dirname, '..');
const COMPU = 'https://mimarca.powcdn.com/uploads/compu.jpg';
const CELULAR = 'https://mimarca.powcdn.com/uploads/celular.jpg';

/** El código de la tienda: sin dependencias, lo que se genera ni las pruebas. */
function codigo(carpeta = RAIZ): string[] {
  return readdirSync(carpeta, { withFileTypes: true }).flatMap((e) => {
    if (e.name.startsWith('.') || ['node_modules', 'out', 'test'].includes(e.name)) return [];
    const ruta = join(carpeta, e.name);
    if (e.isDirectory()) return codigo(ruta);
    return /\.(tsx?|jsx?|mjs|css|mdx?)$/.test(e.name) && !/\.md$/.test(e.name) ? [ruta] : [];
  });
}
/** Un tamaño escrito a mano. `format=json` no es una foto: son sus medidas (lib/medidas.ts). */
const aMano = (fuente: string) => /cdn-cgi\/image\/(?!format=json\b)/.test(fuente);

describe('los tamaños de las fotos no se escriben a mano', () => {
  it('ningún archivo arma la dirección de una foto achicada: para eso está `@hermesecommerce/storefront/fotos`', () => {
    const archivos = codigo();
    expect(archivos.length).toBeGreaterThan(50);
    expect(archivos.filter((a) => aMano(readFileSync(a, 'utf8'))).map((a) => a.slice(RAIZ.length + 1))).toEqual([]);
  });

  it('y si alguien lo hace, la prueba lo ve', () => {
    for (const s of ['`${host}/cdn-cgi/image/width=500,quality=90/${ruta}`', 'url(/cdn-cgi/image/w=500/a.jpg)', '`/cdn-cgi/image/${opciones}/a.jpg`']) expect(aMano(s)).toBe(true);
    expect(aMano('`${foto.origin}/cdn-cgi/image/format=json${foto.pathname}`')).toBe(false);
  });
});

describe('la tarjeta de producto', () => {
  const producto: ProductCardData = {
    key: '1', slug: 'remera', title: 'Remera', image: COMPU, imageHover: CELULAR, price: '$ 1', compareAt: null, colors: [],
  };
  const imgs = (props: object = {}) => renderToStaticMarkup(createElement(ProductCard, { product: producto, ...props })).match(/<img[^>]*>/g) ?? [];

  it('las dos fotos, en los tamaños de `tarjeta` y con lo que mide la grilla', () => {
    const [foto, hover] = imgs();
    for (const [img, src] of [[foto, COMPU], [hover, CELULAR]]) {
      expect(img).toContain(`srcSet="${fotoSrcSet(src, 'tarjeta')}"`);
      expect(img).toContain(`sizes="${SIZES.grilla}"`);
      expect(img).toContain('loading="lazy"');
    }
  });

  it('en otra grilla, con lo que mide ahí', () => {
    for (const img of imgs({ sizes: SIZES.carrusel })) expect(img).toContain(`sizes="${SIZES.carrusel}"`);
  });

  it('una foto que no es del CDN sale como está', () => {
    const [img] = imgs({ product: { ...producto, image: 'https://ejemplo.test/a.jpg' } });
    expect(img).toContain('src="https://ejemplo.test/a.jpg"');
    expect(img).not.toMatch(/srcSet|sizes/);
  });
});

describe('la foto de un bloque', () => {
  let BlockImage: (typeof import('../components/blocks/shared'))['BlockImage'];
  const medidas = vi.fn<(url: string) => Promise<Response>>();
  const dibujar = async (props: object = {}) =>
    text((await prerenderToNodeStream(createElement(BlockImage, { image: COMPU, mobileImage: CELULAR, alt: 'Banner', priority: true, ...props }))).prelude);
  const etiqueta = (html: string, cual: string) => html.match(new RegExp(`<${cual}[^>]*>`))?.[0] ?? '';

  beforeEach(async () => {
    vi.resetModules();
    ({ BlockImage } = await import('../components/blocks/shared'));
    medidas.mockReset().mockImplementation(async (url) => Response.json({ original: url.includes('celular') ? { width: 750, height: 1000 } : { width: 2000, height: 800 } }));
    vi.stubGlobal('fetch', medidas);
  });

  it('cada una en los tamaños de `banner`, sin pedir más ancho del que tiene el archivo', async () => {
    const html = await dibujar({ span: { xs: 12, md: 6 } });
    expect(etiqueta(html, 'img')).toContain(`srcSet="${fotoSrcSet(COMPU, 'banner', 2000)}"`);
    expect(etiqueta(html, 'img')).not.toContain('2880w');
    expect(etiqueta(html, 'source')).toMatch(/srcSet="[^" ]+width=768[^" ]+celular\.jpg 768w"/);
    for (const e of ['img', 'source']) expect(etiqueta(html, e)).toContain(`sizes="${sizesDeBloque({ xs: 12, md: 6 })}"`);
    for (const a of ['alt="Banner"', 'width="2000" height="800"', 'loading="eager"', 'fetchPriority="high"']) expect(etiqueta(html, 'img')).toContain(a);
  });

  it('sin medidas, la lista entera', async () => {
    medidas.mockImplementation(async () => new Response('', { status: 500 }));
    expect(etiqueta(await dibujar(), 'img')).toContain(`srcSet="${fotoSrcSet(COMPU, 'banner')}"`);
  });

  it('una de otro sitio sale como está', async () => {
    const html = await dibujar({ image: 'https://ejemplo.test/a.jpg', mobileImage: 'https://ejemplo.test/b.jpg' });
    expect(etiqueta(html, 'img')).toContain('src="https://ejemplo.test/a.jpg"');
    expect(etiqueta(html, 'source')).toContain('srcSet="https://ejemplo.test/b.jpg"');
    expect(html).not.toContain('cdn-cgi');
  });

  it('lo que mide según su lugar en la página', () => {
    expect(sizesDeBloque({ xs: 12, md: 12 })).toBe('(min-width: 1152px) 1120px, (min-width: 768px) calc(100vw - 32px), calc(100vw - 32px)');
    expect(sizesDeBloque({ xs: 6, md: 4 })).toBe('(min-width: 1152px) 357px, (min-width: 768px) calc(33.33vw - 27px), calc(50vw - 24px)');
    expect(sizesDeBloque({ xs: 12, md: 12 }, { parte: 1 / 3, recortada: true })).toBe('(min-width: 1152px) 373px, (min-width: 768px) calc(33.33vw - 11px), calc(150vw - 48px)');
  });
});

it('si el CDN no puede achicar una foto, el layout deja la original', () => {
  expect(readFileSync(join(RAIZ, 'app/layout.tsx'), 'utf8')).toContain('<RespaldoDeFotos />');
});
