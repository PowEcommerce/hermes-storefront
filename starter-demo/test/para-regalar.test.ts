import { beforeEach, afterEach, describe, expect, it, vi } from 'vitest';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import type { CartLine as LineaDelSdk } from '@hermesecommerce/storefront';

vi.mock('server-only', () => ({}));
const revalidar = vi.hoisted(() => vi.fn());
vi.mock('next/cache', () => ({ revalidatePath: revalidar }));
const cookie = vi.hoisted(() => ({ token: 'crt_x' as string | undefined }));
vi.mock('../lib/cookies', () => ({ leerCarrito: async () => cookie.token, guardarCarrito: async () => {} }));
// El cliente de verdad, sin la caché de Next: se mira qué sale por la red.
vi.mock('@hermesecommerce/storefront/next', async () => {
  const sdk = await import('@hermesecommerce/storefront');
  return { createStorefrontClient: sdk.createStorefrontClient };
});
vi.hoisted(() => Object.assign(process.env, { HERMES_TENANT: 'mimarca', HERMES_API_URL: 'https://api.test' })); // El cliente se arma al importarlo.

import { GET } from '../app/api/carrito/regalos/route';
import { agregarAlCarrito, agregarParaRegalar, quitarLinea } from '../app/carrito/actions';
import { BloqueParaRegalar, ProductosParaRegalar } from '../components/para-regalar/ProductosParaRegalar';
import { CartLine } from '../components/CartLine';
import { estadosParaRegalar, leerProductosParaRegalar, sinImpuestosCents, textoDelTope, type LineaParaRegalar, type ProductoParaRegalar } from '../lib/para-regalar';
import { preciosDeLinea } from '../lib/precios';

const producto = (cambios: Partial<ProductoParaRegalar> = {}): ProductoParaRegalar => ({
  variant_id: 1, item_id: 10, title: 'Caja', tagline: '', images: [], description: '', price_cents: 5000000, price_without_tax_cents: null,
  stock: 9, quantity: 'one', show_in_cart: true, min_cents: null, promo_price_cents: null, ...cambios,
});
// El tote ahorra $ 15.000 y el cuaderno $ 8.000.
const tote = producto({ variant_id: 19, title: 'Tote', price_cents: 1500000, min_cents: 5000000, promo_price_cents: 0 });
const cuaderno = producto({ variant_id: 29, title: 'Cuaderno', price_cents: 1800000, min_cents: 7000000, promo_price_cents: 1000000 });
const gorra = producto({ variant_id: 16, title: 'Gorra', price_cents: 2400000 });
const TODOS = [cuaderno, tote, gorra];

type Linea = LineaDelSdk & LineaParaRegalar & { gift_card?: boolean };
const linea = (id: number, variant_id: number, cambios: Partial<Linea> = {}) =>
  ({ id, variant_id, item_id: variant_id * 10, title: `Producto ${variant_id}`, image: null, quantity: 1, price: '$ 1.000', price_cents: 100000, properties: [], has_special_price: false, regular_price: null, stock: 9, gift_card: false, ...cambios }) as unknown as Linea;
const compra = linea(1, 99);
const estado = (base: number, lineas: Linea[], p: ProductoParaRegalar, todos = TODOS) => estadosParaRegalar(todos, lineas, base).find((e) => e.producto === p)!;

describe('qué muestra cada producto', () => {
  it('por debajo del mínimo dice cuánto falta, con el precio normal; sin promoción, nada', () => {
    expect(estado(4000000, [compra], tote)).toMatchObject({ promoCents: null, aviso: { tipo: 'falta', faltanCents: 1000000, promoCents: 0 } });
    expect(estado(4000000, [compra], gorra).aviso).toBeNull();
  });

  it('al llegar al mínimo (justo), promete el precio sólo al que más ahorra', () => {
    expect(estado(5000000, [compra], tote).promoCents).toBe(0);
    expect(estado(8000000, [compra, linea(2, 19, { gift_promo_price_cents: 0 })], cuaderno)).toMatchObject({ promoCents: null, aviso: null });
  });

  it('si agregarlo le saca la promoción a otro, dice a cuál', () => {
    expect(estado(8000000, [compra, linea(2, 29, { gift_promo_price_cents: 1000000 })], tote)).toMatchObject({ promoCents: 0, leSacaLaPromoA: 'Cuaderno' });
  });

  it('con el mismo ahorro la conserva el que se agregó primero', () => {
    const [a, b] = [1, 2].map((variant_id) => producto({ variant_id, min_cents: 100, promo_price_cents: 0 }));
    expect(estado(100, [compra, linea(2, 1, { gift_promo_price_cents: 0 })], b, [a, b]).promoCents).toBeNull();
  });

  it('agregado, manda lo que contestó la API aunque la regla de acá diga otra cosa', () => {
    expect(estado(8000000, [compra, linea(2, 19)], tote).promoCents).toBeNull();
    expect(estado(0, [compra, linea(2, 19, { gift_promo_price_cents: 0 })], tote).promoCents).toBe(0);
  });

  it('sin un producto común (sólo de regalar o gift cards) no promete nada', () => {
    expect(estado(9000000, [linea(1, 16), linea(2, 50, { gift_card: true })], tote).promoCents).toBeNull();
  });

  it('tope: una, o tantas como productos de la compra sin pasar el stock', () => {
    const libre = producto({ quantity: 'free', stock: 3 });
    const maximo = (quantity: number) => estado(0, [linea(1, 99, { quantity })], libre, [libre]).maximo;
    expect([maximo(1), maximo(2), maximo(8)]).toEqual([1, 2, 3]);
    expect(estado(0, [linea(1, 99, { quantity: 8 })], tote).maximo).toBe(1);
    expect([textoDelTope(1), textoDelTope(3)]).toEqual(['Una unidad por compra.', 'Hasta 3 unidades por compra.']);
  });

  it('el ítem gratis de una promoción no es un artículo: no sube el tope ni habilita el precio promocional', () => {
    const libre = producto({ quantity: 'free' });
    const gratis = linea(-7, 98, { price: '$ 0', price_cents: 0, promotion_gift: true });
    expect(estado(0, [linea(1, 99, { gift_promo_price_cents: null }), gratis], libre, [libre]).maximo).toBe(1);
    expect(estado(9000000, [gratis], tote).promoCents).toBeNull();
  });

  it('el ítem gratis de la misma variante que uno del bloque no lo da por agregado', () => {
    const gratis = linea(-7, 19, { price: '$ 0', price_cents: 0, promotion_gift: true });
    expect(estado(6000000, [compra, gratis], tote)).toMatchObject({ lineas: [], cantidad: 0, promoCents: 0, leSacaLaPromoA: null });
    // Agregado de verdad, se quita sólo su línea.
    const suya = linea(3, 19, { gift_promo_price_cents: 0 });
    expect(estado(6000000, [compra, gratis, suya], tote)).toMatchObject({ lineas: [suya], cantidad: 1 });
    expect(estadosParaRegalar([producto({ variant_id: 19, stock: 0 })], [compra, gratis], 0)).toEqual([]);
  });

  it('el precio sin impuestos acompaña al que se muestra; gratis o sin el dato, no va', () => {
    const p = producto({ price_cents: 1210000, price_without_tax_cents: 1000000 });
    expect([null, 605000, 0].map((promoCents) => sinImpuestosCents({ producto: p, promoCents }))).toEqual([1000000, 500000, null]);
    expect(sinImpuestosCents({ producto: tote, promoCents: null })).toBeNull();
  });

  it('no se ofrece sin stock ni si la marca no lo muestra en el carrito; si ya está, se puede sacar', () => {
    const agotado = producto({ stock: 0 });
    expect(estadosParaRegalar([agotado, producto({ variant_id: 2, show_in_cart: false })], [compra], 0)).toEqual([]);
    expect(estadosParaRegalar([agotado], [compra, linea(2, 1)], 0)).toHaveLength(1);
  });
});

describe('leer la respuesta de la API', () => {
  it('sin título, sin productos o con otra forma no hay bloque', () => {
    for (const mala of [null, '<html>', { title: '', products: [] }, { title: ' ', products: [tote] }, { title: 'R', products: [{ title: 'sin ids' }] }])
      expect(leerProductosParaRegalar(mala)).toBeNull();
  });
  it('una promoción incompleta, sin mínimo o que no baja el precio no se anuncia', () => {
    for (const cambios of [{ min_cents: null }, { min_cents: 0 }, { promo_price_cents: null }, { promo_price_cents: tote.price_cents }])
      expect(leerProductosParaRegalar({ title: 'R', products: [{ ...tote, ...cambios }] })?.products[0]).toMatchObject({ min_cents: null, promo_price_cents: null });
  });
});

describe('los pedidos a la API', () => {
  const pedidos: { url: string; init: RequestInit }[] = [];
  let respuesta: () => Response | Promise<Response>;
  const json = (body: unknown, status = 200) => () => new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } });

  beforeEach(() => {
    pedidos.length = 0;
    cookie.token = 'crt_x';
    revalidar.mockClear();
    vi.stubGlobal('fetch', async (url: string, init: RequestInit) => {
      pedidos.push({ url, init });
      return respuesta();
    });
    vi.spyOn(console, 'error').mockImplementation(() => undefined);
  });
  afterEach(() => {
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  it('los productos: con el carrito, sin caché, con tope de espera y la descripción limpia', async () => {
    respuesta = json({ title: '¿Es para regalar?', products: [{ ...tote, description: '<p onclick="x()">Lona</p><script>alert(1)</script>' }] });
    const r = await GET();
    expect(r.headers.get('Cache-Control')).toBe('private, no-store');
    expect(await r.json()).toMatchObject({ title: '¿Es para regalar?', products: [{ variant_id: 19, description: '<p>Lona</p>' }] });
    expect(pedidos).toHaveLength(1);
    expect(pedidos[0]).toMatchObject({ url: 'https://api.test/api/v2/cart/gift_products', init: { cache: 'no-store', headers: { 'X-Cart-Token': 'crt_x', 'X-Client-ID': 'mimarca' } } });
    expect(pedidos[0].init.signal).toBeInstanceOf(AbortSignal);
  });

  it.each([
    ['la API caída', json({ error: 'x' }, 500)],
    ['una API que no tiene la ruta', json({ error: 'x' }, 404)],
    ['una página de error', () => new Response('<html>')],
    ['un corte o una demora', () => Promise.reject(new DOMException('tarde', 'TimeoutError'))],
  ])('%s: contesta que no hay nada, no un error', async (_, r) => {
    respuesta = r;
    const res = await GET();
    expect([res.status, await res.json()]).toEqual([200, null]);
  });

  it('sin carrito no le pide nada a la API', async () => {
    cookie.token = undefined;
    expect(await (await GET()).json()).toBeNull();
    expect(pedidos).toEqual([]);
  });

  it('agregar desde el bloque manda gift_product; desde la ficha, no', async () => {
    respuesta = json({ success: true, quantity_added: 1, ga4_item: { item_id: '19', item_name: 'Tote', price: 0, quantity: 1 }, event_id_add_to_cart: 'ev' });
    expect(await agregarParaRegalar(19, 1)).toMatchObject({ ok: true, evento: { event: 'add_to_cart' } });
    await agregarAlCarrito(19, 1);
    expect(pedidos.map((p) => JSON.parse(String(p.init.body)))).toEqual([{ variant_id: 19, quantity: 1, gift_product: true }, { variant_id: 19, quantity: 1 }]);
  });

  it('pasado el tope muestra el texto de la API y vuelve a leer el carrito; igual si se cortó', async () => {
    const message = 'De este producto para regalar podés llevar una sola unidad';
    respuesta = json({ success: false, code: 'gift_product_limit', message, error: message, max_quantity: 1 }, 422);
    expect(await agregarParaRegalar(19)).toEqual({ ok: false, message });
    respuesta = () => Promise.reject(new Error('red'));
    expect(await agregarParaRegalar(19)).toMatchObject({ ok: false });
    expect(revalidar).toHaveBeenCalledTimes(2);
  });

  it('sacar algo que ya no está vuelve a leer el carrito', async () => {
    respuesta = json({ error: 'Este producto ya no está en tu carrito' }, 404);
    expect(await quitarLinea(5)).toEqual({ ok: false, message: 'Este producto ya no está en tu carrito' });
    expect(revalidar).toHaveBeenCalledWith('/carrito');
  });
});

describe('el dibujo', () => {
  const html = (e: Parameters<typeof renderToStaticMarkup>[0]) => renderToStaticMarkup(e).replace(/\u00a0/g, ' ');
  const bloque = (lineas: Linea[], baseCents: number, products = TODOS) =>
    html(createElement(BloqueParaRegalar, { datos: { title: '¿Es para regalar?', products }, lineas, baseCents }));

  it('cada producto con su precio, «Ver detalle» y su botón con nombre', () => {
    const h = bloque([compra], 6000000);
    expect(h).toMatch(/<h2[^>]*>¿Es para regalar\?<\/h2>/);
    expect(h).toMatch(/aria-haspopup="dialog" aria-label="Ver detalle de Tote"/);
    expect(h).toContain('aria-label="Agregar Gorra"');
    expect(h).toMatch(/Precio normal: <\/span><s[^>]*>\$ 15\.000<\/s>.*Precio promocional: <\/span><span>Gratis/);
    expect(h).toContain('Sin cargo por superar $ 50.000');
    expect(h).toContain('Te faltan $ 10.000 para que te salga $ 10.000');
    expect(h).toContain('El precio promocional es para un solo producto por pedido.');
    expect(h).not.toContain('$ 0');
  });

  it('agregado: «Quitar»; y los demás dicen cuánto falta', () => {
    const h = bloque([compra, linea(2, 16)], 4000000);
    expect(h).toContain('aria-label="Quitar Gorra"');
    expect(h).toContain('Te faltan $ 10.000 para que te salga gratis');
  });

  it('con cantidad libre se elige hasta el tope', () => {
    const libre = producto({ quantity: 'free', title: 'Tarjeta' });
    const h = bloque([linea(1, 99, { quantity: 3 })], 0, [libre]);
    expect(h).toContain('aria-label="Cantidad de Tarjeta"');
    expect(h.match(/<option/g)).toHaveLength(3);
    expect(h).toContain('Hasta 3 unidades por compra.');
    // El selector llega a lo mismo que dice el texto, también pasadas las 10 y con el máximo de un alta.
    for (const [articulos, tope] of [[24, 24], [300, 99]]) {
      const muchos = bloque([linea(1, 99, { quantity: articulos })], 0, [{ ...libre, stock: 500 }]);
      expect(muchos.match(/<option/g)).toHaveLength(tope);
      expect(muchos).toContain(`Hasta ${tope} unidades por compra.`);
    }
  });

  it('mientras llegan sólo reserva el lugar', () => {
    expect(html(createElement(ProductosParaRegalar, { lineas: [compra], baseCents: 0 }))).toMatch(/^<div class="[^"]*" aria-hidden="true"><\/div>$/);
  });

  it('la línea del carrito: «Gratis», el tope y cuál es la unidad promocional', () => {
    const una = html(createElement(CartLine, { line: linea(2, 19, { price: '$ 0', gift_promo_price_cents: 0, gift_product: true, gift_max_quantity: 1 }) }));
    expect(una).toContain('Gratis');
    expect(una).toContain('Una unidad por compra.');
    expect(una).toMatch(/aria-label="Sumar uno"[^>]*disabled=""/);
    const tres = html(createElement(CartLine, { line: linea(2, 19, { quantity: 3, price: '$ 30.000', gift_promo_price_cents: 0, gift_max_quantity: 5 }) }));
    expect(tres).toContain('$ 30.000');
    expect(tres).toContain('Una unidad gratis');
    expect(tres).not.toMatch(/aria-label="Sumar uno"[^>]*disabled=""/);
  });

  it('el ítem gratis de una promoción va con la cantidad fija: no se cambia ni se saca', () => {
    for (const conLaApp of [{}, { gift_promo_price_cents: null, gift_product: false, gift_max_quantity: null }]) {
      const h = html(createElement(CartLine, { line: linea(-7, 19, { title: 'Medias', price: '$ 0', price_cents: 0, promotion_gift: true, ...conLaApp }) }));
      expect(h).toContain('Medias');
      expect(h).toMatch(/Cantidad: (<!-- -->)?1</);
      expect(h).not.toMatch(/<button|Quitar|Sumar uno|Restar uno/);
    }
    // Las demás, sí; y en el bloque, el mismo producto se ofrece como no agregado.
    expect(html(createElement(CartLine, { line: compra })).match(/<button/g)).toHaveLength(3);
    const h = bloque([compra, linea(-7, 19, { price: '$ 0', price_cents: 0, promotion_gift: true })], 6000000);
    expect(h).toContain('aria-label="Agregar Tote"');
    expect(h).not.toContain('Quitar Tote');
  });

  it('una línea común queda como siempre', () => {
    expect(html(createElement(CartLine, { line: compra }))).not.toMatch(/unidad|Gratis/);
    for (const cambios of [{}, { gift_promo_price_cents: null }, { promotion_gift: true }]) {
      const cero = html(createElement(CartLine, { line: linea(1, 99, { price: '$ 0', price_cents: 0, ...cambios }) }));
      expect(cero).toContain('$ 0');
      expect(cero).not.toContain('Gratis');
    }
  });
});

it('el total de una línea con unidad promocional es el de la API, no el promedio por la cantidad', () => {
  const l = { quantity: 3, price: '$ 10.000', has_special_price: false, regular_price: null, ga4_item: { price: 3333.33 } };
  expect(preciosDeLinea({ ...l, gift_promo_price_cents: 0 }).total.replace(/\u00a0/g, ' ')).toBe('$ 10.000');
});
