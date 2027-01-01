// Las fotos salen del CDN en los tamaños fijos de la plataforma, y nadie inventa otros.
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { ESLint } from 'eslint';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { prerenderToNodeStream } from 'react-dom/static';
import { text } from 'node:stream/consumers';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { fotoSrc, fotoSrcSet } from '@hermesecommerce/storefront/fotos';
import { ProductCard } from '../components/ProductCard';
import type { ProductCardData } from '../lib/catalog';
import { SIZES, sizesDeBloque } from '../lib/fotos';
import { sanitizarHtml } from '../lib/sanitize';

vi.mock('server-only', () => ({}));

const RAIZ = join(__dirname, '..');
const COMPU = 'https://mimarca.powcdn.com/uploads/compu.jpg';
const CELULAR = 'https://mimarca.powcdn.com/uploads/celular.jpg';

/** Cuántos px dice un `sizes` en una ventana de ese ancho. */
function enPantalla(sizes: string, ventana: number): number {
  const regla = sizes.split(', ').find((r) => ventana >= Number(r.match(/^\(min-width: (\d+)px\)/)?.[1] ?? 0)) ?? '';
  const [, signo, px] = regla.match(/ ([+-]) ([\d.]+)px\)$/) ?? [];
  const vw = regla.match(/([\d.]+)vw/)?.[1];
  if (!vw) return Number(regla.match(/([\d.]+)px$/)?.[1]);
  return (Number(vw) * ventana) / 100 + Number(`${signo ?? '+'}${px ?? 0}`);
}

/** El código de la tienda: sin dependencias, lo que se genera ni las pruebas (`test/`, la de la raíz). */
function codigo(carpeta = RAIZ): string[] {
  return readdirSync(carpeta, { withFileTypes: true }).flatMap((e) => {
    if (e.name.startsWith('.') || e.name === 'node_modules' || (carpeta === RAIZ && ['out', 'test'].includes(e.name))) return [];
    const ruta = join(carpeta, e.name);
    if (e.isDirectory()) return codigo(ruta);
    return /\.([cm]?[jt]sx?|css|s[ac]ss|less|json|html|mdx)$/.test(e.name) ? [ruta] : [];
  });
}

/** Un tamaño escrito a mano. `format=json` solo no es una foto: son sus medidas (lib/medidas.ts). */
const aMano = (fuente: string) =>
  /cdn-cgi\/image(?!\/format=json(?![\w,]))/.test(fuente) ||
  // `width=` suelto, para cambiarle el ancho a una ya armada. Con `height=` es una ventana (`window.open`).
  fuente.split('\n').some((r) => /\bwidth=(\d|\\d|\[|\(|\$\{)/.test(r) && !/\bheight=/.test(r));
/** El optimizador de Next: inventa anchos propios. */
const conNextImage = (fuente: string) => /['"]next\/(legacy\/)?image['"]/.test(fuente);

describe('los tamaños de las fotos no se escriben a mano', () => {
  const con = (regla: (fuente: string) => boolean) =>
    codigo().filter((a) => regla(readFileSync(a, 'utf8'))).map((a) => a.slice(RAIZ.length + 1));

  it('mira todo el código de la tienda', () => {
    const archivos = codigo().map((a) => a.slice(RAIZ.length + 1));
    for (const a of ['app/layout.tsx', 'lib/fotos.ts', 'package.json']) expect(archivos).toContain(a);
  });

  it('ningún archivo arma la dirección de una foto achicada: para eso está `@hermesecommerce/storefront/fotos`', () => {
    expect(con(aMano)).toEqual([]);
  });

  it('ni usa `next/image`', () => {
    expect(con(conNextImage)).toEqual([]);
  });

  it('y si alguien lo hace, la prueba lo ve', () => {
    for (const s of [
      '`${host}/cdn-cgi/image/width=500,quality=90/${ruta}`',
      'url(/cdn-cgi/image/w=500/a.jpg)',
      '`/cdn-cgi/image/${opciones}/a.jpg`',
      "const BASE = '/cdn-cgi/image';",
      '`${BASE}/width=${ancho}/a.jpg`',
      '/cdn-cgi/image/format=json,width=500/a.jpg',
      "fotoSrc(url, 'ficha').replace('width=1080', 'width=1200')",
      "fotoSrc(url, 'ficha').replace(/width=\\d+/, tamano)",
    ]) expect(aMano(s), s).toBe(true);
    for (const s of [
      '`${foto.origin}/cdn-cgi/image/format=json${foto.pathname}`',
      '<img width={500} height={300} />',
      '<meta name="viewport" content="width=device-width" />',
      "window.open(url, '_blank', 'width=600,height=400')",
      '@media (min-width: 768px) { a { width: 50% } }',
    ]) expect(aMano(s), s).toBe(false);
    expect(conNextImage("import Image from 'next/image';")).toBe(true);
    expect(conNextImage('/// <reference types="next/image-types/global" />')).toBe(false);
  });
});

describe('ninguna foto sale sin achicar', () => {
  const REGLA = 'hermes/foto-achicada';
  const eslint = new ESLint({ cwd: RAIZ, ruleFilter: ({ ruleId }) => ruleId === REGLA });

  it('en todo el código de la tienda', async () => {
    const malas = (await eslint.lintFiles(['.'])).flatMap((r) => r.messages.map((m) => `${r.filePath.slice(RAIZ.length + 1)}:${m.line} ${m.message}`));
    expect(malas).toEqual([]);
  }, 60_000);

  it('y si alguien pone una suelta, el lint la ve y dice qué usar', async () => {
    const marca = async (codigo: string) => (await eslint.lintText(codigo, { filePath: join(RAIZ, 'components/Nuevo.tsx') }))[0].messages;
    const [suelta, ...mas] = await marca('export const Foto = ({ p }: { p: { image: string } }) => <img src={p.image!} alt="" />;');
    expect(mas).toEqual([]);
    expect(suelta).toMatchObject({ ruleId: REGLA, severity: 2, message: expect.stringContaining('fotoProps(src, uso, sizes)') });
    expect(await marca('export const Foto = ({ p }: { p: { image: string } }) => <img {...fotoProps(p.image!, "tarjeta", "25vw")} alt="" />;')).toEqual([]);
  }, 60_000);

  it('ni las que vienen en un texto del backoffice', () => {
    const img = (atributos: string) => sanitizarHtml(`<p><img src="${COMPU}"${atributos} /></p>`);
    expect(img('')).toBe(`<p><img src="${fotoSrc(COMPU, 'banner')}" loading="lazy" decoding="async" /></p>`);
    expect(img(' width="300" srcset="https://ejemplo.test/b.jpg 2x"')).toBe(`<p><img src="${fotoSrc(COMPU, 'tarjeta')}" width="300" loading="lazy" decoding="async" /></p>`);
  });
});

describe('la tarjeta de producto', () => {
  const producto: ProductCardData = {
    key: '1', slug: 'remera', title: 'Remera', image: COMPU, imageHover: CELULAR, price: '$ 1', compareAt: null, colors: [], discount: null, badges: [],
  };
  const imgs = (props: object = {}) => renderToStaticMarkup(createElement(ProductCard, { product: producto, ...props })).match(/<img[^>]*>/g) ?? [];

  it('la primera foto, en los tamaños de `tarjeta` y con lo que mide la grilla', () => {
    const [foto] = imgs();
    expect(foto).toContain(`srcSet="${fotoSrcSet(COMPU, 'tarjeta')}"`);
    expect(foto).toContain(`sizes="${SIZES.grilla}"`);
    expect(foto).toContain('loading="lazy"');
  });

  it('la del hover no se pide al entrar (components/SegundaFoto.tsx)', () => {
    const [, hover, ...mas] = imgs();
    expect(hover).toMatch(/^<img alt=""/);
    expect(hover).not.toMatch(/src/i);
    expect(mas).toEqual([]);
  });

  it('en otra grilla, con lo que mide ahí', () => {
    expect(imgs({ sizes: SIZES.carrusel })[0]).toContain(`sizes="${SIZES.carrusel}"`);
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

  // Proporciones y no medidas: si cambiás el ancho de la página y lib/fotos.ts, siguen valiendo.
  it('lo que mide según su lugar en la página', () => {
    const entero = { xs: 12, md: 12 } as const;
    const [compu, celular] = [enPantalla(sizesDeBloque(entero), 1440), enPantalla(sizesDeBloque(entero), 390)];
    expect(compu).toBeGreaterThan(celular);
    expect(celular).toBeLessThanOrEqual(390);
    const mitad = sizesDeBloque({ xs: 6, md: 6 });
    expect(enPantalla(mitad, 1440) / compu).toBeCloseTo(0.5, 1);
    expect(enPantalla(mitad, 390) / celular).toBeCloseTo(0.5, 1);
    const parte = sizesDeBloque(entero, { parte: 1 / 3 });
    expect(enPantalla(parte, 1440) / compu).toBeCloseTo(1 / 3, 1);
    expect(enPantalla(parte, 390)).toBe(celular);
    expect(enPantalla(sizesDeBloque(entero, { recortada: true }), 390) / celular).toBeCloseTo(1.5, 1);
    // Al 40% recién desde 992: a 800, todavía ocupa el bloque entero.
    expect(enPantalla(sizesDeBloque(entero, { parte: 0.4, desde: 992 }), 800)).toBe(enPantalla(sizesDeBloque(entero), 800));
    expect(enPantalla(sizesDeBloque(entero, { parte: 0.4, desde: 992 }), 1440)).toBe(enPantalla(sizesDeBloque(entero, { parte: 0.4 }), 1440));
  });
});

it('si el CDN no puede achicar una foto, el layout deja la original', () => {
  expect(readFileSync(join(RAIZ, 'app/layout.tsx'), 'utf8')).toContain('<RespaldoDeFotos />');
});
