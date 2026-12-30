import { createElement, lazy, type ComponentType } from 'react';
import { prerenderToNodeStream } from 'react-dom/static';
import { text } from 'node:stream/consumers';
import { beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('server-only', () => ({}));
// En la tienda lo resuelve Next (y se dibuja en el servidor, como acá).
vi.mock('next/dynamic', () => ({ default: (cargar: () => Promise<{ default: ComponentType }>) => lazy(cargar) }));
const catalog = vi.hoisted(() => ({ bySkus: vi.fn(), products: vi.fn() }));
vi.mock('../lib/hermes', () => ({ hermes: { catalog } }));

import { PageBlocks, tiposQueDibuja } from '../components/blocks/PageBlocks';
import { productsForBlocks } from '../lib/content';
import { estaAgotado, ladosDeLasFichas, leerShopTheLook, skusDeLosLooks } from '../lib/shop-the-look';
import { CDN, pagina, porSku } from './fixtures/canvas';

const look = (n: number, skus: string[], cambios = {}) => ({
  id: n,
  posimg: n,
  image: `${CDN}/look-${n}.jpg`,
  mobile_image: `${CDN}/look-${n}-celular.jpg`,
  alt: `Look ${n}`,
  hotspots: skus.map((sku, i) => ({ sku, x: 20 + i * 10, y: 30 + i * 10 })),
  ...cambios,
});
const bloque = (items: unknown, cambios = {}) => ({ id: 9, type: 'PageBlock::ShopTheLook', width: 100, active: true, title: 'Los looks', subtitle: null, items, ...cambios });
const leer = (items: unknown, cambios = {}) => leerShopTheLook(bloque(items, cambios));
const dibujar = async (page: ReturnType<typeof pagina>, products: ReturnType<typeof porSku>[] = []) =>
  text((await prerenderToNodeStream(createElement(PageBlocks, { page, products }))).prelude);
const puntos = (html: string) => [...html.matchAll(/aria-label="([^"]*)" aria-pressed="false"/g)].map((m) => m[1]);

beforeEach(() => {
  vi.clearAllMocks();
});

describe('lo que se lee del bloque', () => {
  it('los looks van en el orden del backoffice, sólo con foto y con algún punto', () => {
    const r = leer([look(3, ['C']), look(1, ['A']), look(2, []), look(4, ['D'], { image: null }), null]);
    expect(r?.looks.map((l) => l.alt)).toEqual(['Look 1', 'Look 3']);
  });

  it('un punto sin SKU o sin lugar se saltea, y uno que se pasa queda en el borde', () => {
    const hotspots = [{ sku: ' A ', x: '12,5', y: 130 }, { sku: '', x: 1, y: 1 }, { sku: 'B', x: null, y: 2 }, 'x'];
    expect(leer([look(1, [], { hotspots })])?.looks[0].puntos).toEqual([{ sku: 'A', x: 12.5, y: 100 }]);
  });

  it('sin ningún look, con datos rotos o de otro tipo, no hay nada para dibujar', () => {
    for (const items of [[], undefined, 'x', [look(1, [])]]) expect(leer(items)).toBeNull();
    expect(leerShopTheLook({ type: 'PageBlock::Banner' })).toBeNull();
  });

  it('sin título lleva el de siempre', () => {
    expect(leer([look(1, ['A'])], { title: ' ' })?.titulo).toBe('SHOP THE LOOK');
  });
});

describe('los productos', () => {
  it('van en el pedido único de la página, sin repetir', async () => {
    catalog.bySkus.mockResolvedValue({ records: [porSku('A')] });
    const carrusel = { id: 5, type: 'PageBlock::SkuCarousel', width: 100, active: true, sku_carousel: 'A,Z' };
    const page = pagina(carrusel, bloque([look(1, ['A', 'B']), look(2, ['B', 'C'])]));
    expect(skusDeLosLooks(page.blocks)).toEqual(['A', 'B', 'C']);
    await productsForBlocks(page);
    expect(catalog.bySkus.mock.calls).toEqual([[['A', 'Z', 'B', 'C']]]);
  });

  it('agotado: el color de la prenda no tiene ningún talle con stock', () => {
    const color = (id: number) => ({ name: 'Color', actable_option_id: id });
    const talle = (t: string, hay: boolean) => ({ name: 'Talle', actable_option_id: 90, specific: { description: t, with_stock: `${t}${hay}` } });
    const con = (options: unknown[], cambios = {}) => porSku('A', { variant: { sku: 'A', main_property: { actable_id: 1 }, options }, ...cambios });
    // El otro color tiene stock: no cuenta.
    expect(estaAgotado(con([color(1), talle('S', false), color(2), talle('S', true)]))).toBe(true);
    expect(estaAgotado(con([color(1), talle('S', false), color(1), talle('M', true)], { total_stock: 0 }))).toBe(false);
    // Con el talle primero.
    expect(estaAgotado(con([talle('S', true), color(1), talle('S', false), color(2)]))).toBe(false);
    expect(estaAgotado(con([talle('S', false), color(1), talle('S', true), color(2)]))).toBe(true);
    // Sin colores, y sin talles.
    expect(estaAgotado(con([talle('S', false), talle('M', true)]))).toBe(false);
    expect(estaAgotado(porSku('A', { total_stock: 0 }))).toBe(true);
    expect(estaAgotado(porSku('A', { total_stock: 0, has_store_stock: true }))).toBe(false);
    expect(estaAgotado(porSku('A', { total_stock: null }))).toBe(false);
  });
});

describe('el dibujo', () => {
  it('cada punto en su lugar, y su ficha con precio y link al color de la foto', async () => {
    const oferta = porSku('A', {
      variant: { sku: 'A', main_property: { option_id: 33 }, non_formatted_price: 10000, non_formatted_special_price: 8000, has_special_price: true },
    });
    const h = await dibujar(pagina(bloque([look(1, ['A', 'B'])], { subtitle: 'Verano', text_color: '#ff0000' })), [oferta, porSku('B', { total_stock: 0 })]);
    expect(h).toContain('data-block-id="9"');
    expect(h).toMatch(/<h2 [^>]*style="color:#ff0000"[^>]*>Los looks<\/h2>/);
    expect(h).toContain('Verano');
    expect(h).toMatch(/<source [^>]*srcSet="[^"]*look-1-celular\.jpg"/);
    expect(h).toContain('alt="Look 1"');
    expect(puntos(h)).toEqual(['Producto A', 'Producto B']);
    expect(h).toContain('style="--x:20%;--y:30%"');
    expect(h).toContain('href="/productos/producto-a?color=33"');
    expect(h).toMatch(/<s [^>]*>\$\s10\.000<\/s><span[^>]*>\$\s8\.000<\/span>/);
    expect(h).toMatch(/Producto B<\/span><span[^>]*>Agotado<\/span>/);
  });

  it('una prenda que el catálogo no devuelve no dibuja su punto; sin catálogo, quedan las fotos', async () => {
    const page = pagina(bloque([look(1, ['A', 'B'])]));
    expect(puntos(await dibujar(page, [porSku('B')]))).toEqual(['Producto B']);
    const sin = await dibujar(page);
    expect(puntos(sin)).toEqual([]);
    expect(sin).toContain('look-1.jpg');
  });

  it('dos prendas del mismo color comparten producto y las dos tienen su punto', async () => {
    expect(puntos(await dibujar(pagina(bloque([look(1, ['A', 'A-2'])])), [porSku('A')]))).toEqual(['Producto A', 'Producto A']);
  });

  it('con tres looks hay páginas de a dos; con dos, no', async () => {
    const con = (n: number) => dibujar(pagina(bloque(Array.from({ length: n }, (_, i) => look(i + 1, ['A'])))), [porSku('A')]);
    expect(await con(3)).toContain('aria-label="Página 2 de 2"');
    expect(await con(2)).not.toContain('Looks siguientes');
    expect(await con(1)).not.toContain('Look 1 de');
  });

  it('sin nada para mostrar no ocupa lugar, y el editor lo ofrece', async () => {
    expect(await dibujar(pagina(bloque([])))).not.toContain('<section');
    expect(tiposQueDibuja()).toContain('PageBlock::ShopTheLook');
  });
});

describe('de qué lado va cada ficha', () => {
  it('con dos looks, hacia afuera; uno solo las reparte', () => {
    expect(ladosDeLasFichas([10, 90], false, 'derecha')).toEqual(['derecha', 'derecha']);
    expect(ladosDeLasFichas([10, 90], true, 'izquierda')).toEqual(['izquierda', 'derecha']);
    expect(ladosDeLasFichas([10, 20, 30], true, 'derecha')).toEqual(['izquierda', 'izquierda', 'derecha']);
    expect(ladosDeLasFichas([70], true, 'izquierda')).toEqual(['derecha']);
  });
});
