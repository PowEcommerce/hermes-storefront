import { createElement, lazy, type ComponentType, type ReactElement } from 'react';
import { prerenderToNodeStream } from 'react-dom/static';
import { text } from 'node:stream/consumers';
import { beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('server-only', () => ({}));
// En la tienda lo resuelve Next (y se dibuja en el servidor, como acá).
vi.mock('next/dynamic', () => ({ default: (cargar: () => Promise<{ default: ComponentType }>) => lazy(cargar) }));
const catalog = vi.hoisted(() => ({ bySkus: vi.fn(), products: vi.fn() }));
vi.mock('../lib/hermes', () => ({ hermes: { catalog } }));

import { PageBlocks, tiposQueDibuja } from '../components/blocks/PageBlocks';
import { categoryProductsForBlocks, productsForBlocks, type ProductsByCategory } from '../lib/content';
import { cardFromListado } from '../lib/catalog';
import { bloque, boton, canvas, CDN, cuenta, deCategoria, foto, pagina, parrafo, porSku, productos, titulo } from './fixtures/canvas';

const html = async (elemento: ReactElement) => text((await prerenderToNodeStream(elemento)).prelude);
const dibujar = (page: ReturnType<typeof pagina>, props: { products?: ReturnType<typeof porSku>[]; productsByCategory?: ProductsByCategory } = {}) =>
  html(createElement(PageBlocks, { page, ...props }));
const conCanvas = (slides: unknown[][], cambios = {}, delBloque = {}) => pagina(bloque(canvas(slides, cambios), delBloque));
const delListado = (id: number, cambios = {}) => ({ id, slug: `abrigo-${id}`, title: `Abrigo ${id}`, image_url: `${CDN}/${id}.jpg`, variant: { id, price: '$ 100' }, ...cambios });

const cuantas = (donde: string, que: string | RegExp) => donde.match(new RegExp(que, 'g'))?.length ?? 0;

beforeEach(() => {
  vi.clearAllMocks();
  vi.spyOn(console, 'error').mockImplementation(() => {});
});

describe('«Armá tu bloque» en la página', () => {
  it('dibuja cada pieza con su etiqueta, su lugar y su link de la tienda', async () => {
    const h = await dibujar(conCanvas([[titulo, parrafo, { ...boton, new_tab: true }, foto]], {}, { ancla: 'invierno' }));
    expect(h).toContain('data-block-id="77"');
    expect(h).toMatch(/<h2 data-texto="xl">Llegó el invierno<\/h2>/);
    expect(h).toMatch(/<p data-texto="m" style="--pieza-color:#334455">Abrigos, buzos\ny botas\.<\/p>/);
    expect(h).toMatch(/style="--x:1;--y:1;--w:7;--h:3;--capa:1"/);
    expect(h).toMatch(/<a [^>]*href="\/categorias\/camperas"[^>]*>Ver camperas<\/a>/);
    expect(h).toMatch(/target="_blank" rel="noopener noreferrer"/);
    expect(h).toContain('id="invierno"');
    // Un solo slide: sin carrusel ni botón de pausa.
    expect(h).not.toContain('<button');
  });

  it('la primera foto carga ya sólo si el bloque es lo primero de la página', async () => {
    const dos = conCanvas([[foto], [{ ...foto, id: 'g' }]]);
    expect(cuantas(await dibujar(dos), 'loading="eager" fetchPriority="high"')).toBe(1);
    const banner = { id: 1, type: 'PageBlock::Banner', width: 100, active: true, image: `${CDN}/b.jpg` };
    const segundo = await dibujar(pagina(banner, bloque(canvas([[foto]]))));
    expect(segundo).toMatch(/data-foto=""[^>]*loading="lazy"/);
  });

  it('con dos slides hay carrusel, con las flechas y los puntos elegidos', async () => {
    const h = await dibujar(conCanvas([[titulo], [titulo]]));
    expect(cuantas(h, 'aria-roledescription="slide"')).toBe(2);
    expect(h).toContain('aria-label="Siguiente"');
    expect(h).not.toContain('Frenar el movimiento');
    const solo = await dibujar(conCanvas([[titulo], [titulo]], { carousel: { autoplay: 5, arrows: false, dots: false } }));
    expect(solo).not.toContain('aria-label="Siguiente"');
    expect(solo).not.toContain('Ir al 1');
    expect(solo).toContain('Frenar el movimiento');
  });

  it('con sólo un video lleva un botón para pausarlo; con sólo una foto, no', async () => {
    const video = `${CDN}/v.mp4`;
    const botones = async (...slides: unknown[]) => cuantas(await dibujar(pagina(bloque(canvas([], { slides })))), 'Frenar el movimiento');
    expect(await botones({ background: null, pieces: [{ ...foto, image: null, video }] })).toBe(1);
    expect(await botones({ background: { video }, pieces: [titulo] })).toBe(1);
    expect(await botones({ background: { video }, pieces: [titulo] }, { background: null, pieces: [titulo] })).toBe(1);
    expect(await botones({ background: null, pieces: [foto] })).toBe(0);
  });

  it('las piezas ocultas en celular quedan marcadas y el texto que corre se lee una vez', async () => {
    const h = await dibujar(conCanvas([[{ ...titulo, effect: 'marquee', mobile: { hidden: true, align: 'center' } }]]));
    expect(h).toMatch(/data-al-celular="center" data-sin-celular=""/);
    expect(cuantas(h, '<span>Llegó el invierno</span>')).toBe(1);
    expect(cuantas(h, '<span aria-hidden="true">Llegó el invierno</span>')).toBeGreaterThan(1);
    expect(h).toContain('Frenar el movimiento');
  });

  it('la cuenta regresiva no trae los números en el HTML, que queda en caché', async () => {
    const h = await dibujar(conCanvas([[cuenta]]));
    expect(h).toMatch(/role="timer"/);
    expect(h).toContain('data-esperando=""');
    expect(h).toMatch(/data-al-terminar=""[^>]*>Ya terminó/);
  });

  it('un link que sale de la tienda va en la misma pestaña, salvo que se pida otra', async () => {
    const h = await dibujar(conCanvas([[{ ...boton, href: 'https://otro.test/x' }]]));
    expect(h).toMatch(/<a href="https:\/\/otro\.test\/x" data-boton="primary"/);
  });

  it('un bloque mal formado o vacío no ocupa lugar, y el resto de la página sigue', async () => {
    const banner = { id: 1, type: 'PageBlock::Banner', width: 100, active: true, image: `${CDN}/b.jpg` };
    for (const roto of [null, 'x', {}, { slides: 3 }, canvas([[]]), canvas([[{ type: 'holograma' }]]), canvas([[productos]])]) {
      const h = await dibujar(pagina(bloque(roto), banner));
      expect(h, JSON.stringify(roto)).not.toContain('data-block-id="77"');
      expect(h).toContain('data-block-id="1"');
    }
  });

  it('un tipo de pieza desconocido se saltea y las demás se dibujan', async () => {
    const h = await dibujar(conCanvas([[{ ...titulo, id: 'z', type: 'holograma' }, titulo]]));
    expect(cuantas(h, 'data-pieza=')).toBe(1);
  });
});

describe('los productos del bloque', () => {
  it('elegidos a mano: en su orden, sin los agotados ni los que no tienen foto, y hasta el tope', async () => {
    const products = [porSku('A'), porSku('B', { total_stock: 0 }), porSku('C', { image_url: null }), porSku('D'), porSku('E')];
    const h = await dibujar(conCanvas([[{ ...productos, skus: ['D', 'A', 'B', 'C', 'E'], limit: 2 }]]), { products });
    expect([...h.matchAll(/<li.*?href="\/productos\/([\w-]+)"/g)].map((m) => m[1])).toEqual(['producto-d', 'producto-a']);
  });

  it('de una categoría, con la tarjeta de la tienda', async () => {
    const productsByCategory = { abrigos: [1, 2, 3, 4, 5].map((id) => cardFromListado(delListado(id) as never)) };
    const h = await dibujar(conCanvas([[{ ...deCategoria, columns: 3 }]]), { productsByCategory });
    expect(cuantas(h, '<li')).toBe(5);
    expect(cuantas(h, 'data-despues-compu')).toBe(2);
    expect(cuantas(h, 'data-despues-celular')).toBe(2);
  });

  it('sin ninguno, la pieza no se dibuja y las demás sí', async () => {
    const h = await dibujar(conCanvas([[titulo, productos, deCategoria]]));
    expect(cuantas(h, 'data-pieza=')).toBe(1);
  });

  it('se piden una vez por página: los SKUs todos juntos y un pedido por categoría', async () => {
    catalog.bySkus.mockResolvedValue({ records: [porSku('A')] });
    catalog.products.mockResolvedValue({ items: [delListado(1)] });
    const sku = { id: 5, type: 'PageBlock::SkuCarousel', width: 100, active: true, sku_carousel: 'A,Z' };
    const page = pagina(sku, bloque(canvas([[productos, deCategoria], [{ ...deCategoria, limit: 12 }]])), bloque(canvas([[deCategoria]]), { id: 78 }));
    const [skus, categorias] = await Promise.all([productsForBlocks(page), categoryProductsForBlocks(page)]);
    expect(catalog.bySkus.mock.calls).toEqual([[['A', 'Z', 'B']]]);
    expect(catalog.products.mock.calls).toEqual([[{ category: 'abrigos', limit: 12 }, { signal: expect.any(AbortSignal) }]]);
    expect(skus).toHaveLength(1);
    expect(categorias.abrigos.map((t) => t.slug)).toEqual(['abrigo-1']);
  });

  it('una categoría que no contesta no frena la página: queda vacía y las demás salen', async () => {
    const corte = new AbortController();
    const espera = vi.spyOn(AbortSignal, 'timeout').mockReturnValue(corte.signal);
    catalog.products.mockImplementation(({ category }: { category: string }, { signal }: { signal: AbortSignal }) =>
      category === 'colgada'
        ? new Promise((_, falla) => signal.addEventListener('abort', () => falla(signal.reason)))
        : Promise.resolve({ items: [delListado(1)] }),
    );
    const piezas = ['colgada', 'abrigos'].map((slug) => ({ ...deCategoria, id: slug, category_slug: slug }));
    const pedido = categoryProductsForBlocks(conCanvas([piezas]));
    corte.abort();
    const r = await pedido;
    expect([r.colgada.length, r.abrigos.length]).toEqual([0, 1]);
    expect(espera).toHaveBeenCalledWith(3000);
    espera.mockRestore();
  });

  it('muchas categorías se piden de a 6, sin perder ninguna', async () => {
    let enCurso = 0;
    let maximo = 0;
    catalog.products.mockImplementation(async ({ category }: { category: string }) => {
      maximo = Math.max(maximo, ++enCurso);
      await new Promise((listo) => setTimeout(listo, 1));
      enCurso--;
      if (category === 'c7') throw new Error('caída');
      return { items: [delListado(Number(category.slice(1)) + 1)] };
    });
    const piezas = Array.from({ length: 160 }, (_, i) => ({ ...deCategoria, id: `q${i}`, category_slug: `c${i}` }));
    const slides = Array.from({ length: 8 }, (_, s) => piezas.slice(s * 20, s * 20 + 20));
    const r = await categoryProductsForBlocks(conCanvas(slides));
    expect(maximo).toBe(6);
    expect(catalog.products).toHaveBeenCalledTimes(160);
    expect(Object.keys(r)).toHaveLength(160);
    expect(Object.keys(r).filter((c) => r[c].length !== 1)).toEqual(['c7']);
    expect(r.c159[0].slug).toBe('abrigo-160');
  });

  it('un producto vacío en la respuesta se saltea y los demás salen', async () => {
    catalog.products.mockResolvedValue({ items: [null, delListado(1), undefined, { id: 9, variant: null }, delListado(2)] });
    catalog.bySkus.mockResolvedValue({ records: [null, porSku('A'), undefined, porSku('B')] });
    const page = conCanvas([[productos, { ...deCategoria, y: 5 }]]);
    const [products, productsByCategory] = [await productsForBlocks(page), await categoryProductsForBlocks(page)];
    expect(productsByCategory.abrigos.map((t) => t.slug)).toEqual(['abrigo-1', 'abrigo-2']);
    expect(cuantas(await dibujar(page, { products, productsByCategory }), '<li')).toBe(4);
  });

  it('una página sin el bloque no pide nada de más, y si un pedido falla la página sigue', async () => {
    const banner = pagina({ id: 1, type: 'PageBlock::Banner', width: 100, active: true });
    expect(await productsForBlocks(banner)).toEqual([]);
    expect(await categoryProductsForBlocks(banner)).toEqual({});
    expect(catalog.bySkus).not.toHaveBeenCalled();
    expect(catalog.products).not.toHaveBeenCalled();
    catalog.products.mockRejectedValue(new Error('caída'));
    expect(await categoryProductsForBlocks(conCanvas([[deCategoria]]))).toEqual({ abrigos: [] });
  });
});

describe('el hero', () => {
  const fondo = { image: `${CDN}/fondo.jpg` };
  const hero = async (slides: unknown[], delBloque = {}) =>
    (await dibujar(pagina(bloque(canvas([], { slides }), delBloque)))).includes('data-hero=""');
  it('va debajo del header sólo a todo el ancho y con foto de fondo en todos sus slides', async () => {
    expect(await hero([{ background: fondo, pieces: [titulo] }])).toBe(true);
    expect(await hero([{ background: fondo, pieces: [titulo] }, { background: null, pieces: [titulo] }])).toBe(false);
    expect(await hero([{ background: { color: '#112233' }, pieces: [titulo] }])).toBe(false);
    expect(await hero([{ background: fondo, pieces: [titulo] }], { width: 50, bootstrap_class: { xs: 'col-xs-12', md: 'col-md-6' } })).toBe(false);
  });
});

describe('tiposQueDibuja', () => {
  it('sale del registro, con los componentes propios de la tienda', () => {
    expect(tiposQueDibuja()).toEqual(expect.arrayContaining(['PageBlock::Banner', 'PageBlock::SkuCarousel', 'PageBlock::Canvas']));
    expect(tiposQueDibuja()).not.toContain('PageBlock::KitlookCarousel');
    expect(tiposQueDibuja({ 'PageBlock::KitlookCarousel': () => null })).toContain('PageBlock::KitlookCarousel');
    expect(tiposQueDibuja({ 'PageBlock::Video': undefined })).not.toContain('PageBlock::Video');
  });
});
