import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { avisoDeLosProductos, avisoDelError } from '../lib/aviso-de-carrito';

vi.mock('server-only', () => ({}));
import { armarCarrito, destinoDelLink, leerRecupero, recuperarCarrito, redirigirAlRecupero } from '../lib/carrito-por-link';

const R = 'mimarca.12.1800000000.firma-de-prueba';
const pedidos: { url: string; init: RequestInit }[] = [];
let respuesta: () => Response | Promise<Response>;

beforeEach(() => {
  pedidos.length = 0;
  vi.stubEnv('HERMES_TENANT', 'mimarca');
  vi.stubEnv('HERMES_PRIVATE_TOKEN', 'psk_x');
  vi.stubEnv('HERMES_PUBLIC_TOKEN', 'pst_x');
  vi.stubEnv('HERMES_API_URL', 'https://api.test/api');
  vi.stubGlobal('fetch', async (url: string, init: RequestInit) => {
    pedidos.push({ url, init });
    return respuesta();
  });
  vi.spyOn(console, 'error').mockImplementation(() => undefined);
});
afterEach(() => {
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

const json = (body: unknown, status = 200, headers: Record<string, string> = {}) => () =>
  new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json', ...headers } });

const ga4 = { item_id: '501', item_name: 'Remera', price: 100, quantity: 2 };

describe('armarCarrito', () => {
  it('un solo pedido, con los parámetros como vinieron, el carrito y la IP de quien navega', async () => {
    respuesta = json(
      { success: true, added: 1, items: [{ status: 'agregado' }], events: [{ quantity_added: 2, event_id_add_to_cart: 'ev', ga4_item: ga4 }] },
      200,
      { 'X-Cart-Token': 'crt_nuevo' },
    );
    const r = await armarCarrito({ items: '501:2', skus: 'A,B:1' }, { cartToken: 'crt_1', ip: '181.1.2.3' });
    expect(pedidos).toHaveLength(1);
    expect(pedidos[0].url).toBe('https://api.test/api/v2/cart/build');
    expect(JSON.parse(String(pedidos[0].init.body))).toEqual({ items: '501:2', skus: 'A,B:1' });
    expect(Object.fromEntries(new Headers(pedidos[0].init.headers))).toEqual({
      accept: 'application/json',
      'content-type': 'application/json',
      'x-storefront-private-token': 'psk_x',
      'x-visitor-ip': '181.1.2.3',
      'x-cart-token': 'crt_1',
      'x-client-id': 'mimarca',
      'user-agent': 'hermes-tienda',
    });
    expect(r).toMatchObject({ ok: true, aviso: null, cartToken: 'crt_nuevo', eventos: [{ event: 'add_to_cart' }] });
  });

  it('con el token privado revocado, se arma con el público y sin la IP', async () => {
    respuesta = () => (pedidos.length === 1 ? json({ code: 'token_revocado' }, 401)() : json({ success: true, items: [{ status: 'agregado' }], events: [] })());
    expect(await armarCarrito({ items: '501:1' }, { cartToken: 'crt_1', ip: '181.1.2.3' })).toMatchObject({ ok: true });
    const h = new Headers(pedidos[1].init.headers);
    expect([h.get('x-storefront-token'), h.get('x-storefront-private-token'), h.get('x-visitor-ip'), h.get('x-cart-token')]).toEqual(['pst_x', null, null, 'crt_1']);
    expect(pedidos).toHaveLength(2);
  });

  it('nada nuevo en el carrito: ningún evento', async () => {
    respuesta = json({ success: true, items: [{ status: 'agregado' }], events: [] });
    expect(await armarCarrito({ items: '501:1' }, {})).toEqual({ ok: true, aviso: null, eventos: [], cartToken: null });
  });

  it('un link con más de 50 productos: lo dice', async () => {
    respuesta = json({ success: true, over_limit: 3, items: [{ status: 'agregado', title: 'A' }], events: [] });
    expect(await armarCarrito({ items: '1:1' }, {})).toMatchObject({ aviso: { detalles: [{ texto: expect.stringContaining('más productos') }] } });
  });

  it('link sin productos: lo explica, no ofrece reintentar', async () => {
    respuesta = json({ success: false, code: 'link_invalido', items: [], events: [] }, 400);
    expect(await armarCarrito({}, {})).toMatchObject({ ok: true, aviso: { titulo: 'El link venció o está incompleto' } });
  });

  it.each([
    ['la API caída', () => json({ error: 'x' }, 500)()],
    ['una página de error del firewall', () => new Response('<html>', { status: 403 })],
    ['un 401 con código', () => json({ code: 'token_revocado' }, 401)()],
    ['un 403 con código', () => json({ code: 'app_apagada' }, 403)()],
    ['demasiados pedidos', () => json({ success: false, code: 'demasiados_intentos' }, 429)()],
    ['sin conexión', () => Promise.reject(new Error('red'))],
  ])('%s: se puede probar de nuevo', async (_, resp) => {
    respuesta = resp as () => Response;
    expect(await armarCarrito({ items: '1:1' }, {})).toMatchObject({ ok: false });
  });
});

describe('recuperarCarrito', () => {
  it('carrito: sigue el 302 sin ir a su destino y guarda el carrito nuevo', async () => {
    respuesta = json({ restored: 2 }, 302, { Location: '/checkout/carrito', 'X-Cart-Token': 'crt_n' });
    expect(await recuperarCarrito({ tipo: 'carrito', r: R }, {})).toEqual({ ok: true, aviso: null, eventos: [], cartToken: 'crt_n' });
    expect(pedidos[0]).toMatchObject({ url: `https://api.test/api/v2/cart/recover?r=${R}`, init: { redirect: 'manual' } });
  });

  it('link vencido: lo dice sólo a quien se queda sin carrito', async () => {
    respuesta = json({ restored: 0 }, 302);
    expect(await recuperarCarrito({ tipo: 'carrito', r: R }, {})).toMatchObject({ ok: true, aviso: avisoDelError('link_invalido') });
    // Con carrito, 0 también es «ya era éste» (abrió el link dos veces).
    expect(await recuperarCarrito({ tipo: 'carrito', r: R }, { cartToken: 'crt_1' })).toMatchObject({ ok: true, aviso: null });
  });

  it('pedido: por su token firmado', async () => {
    respuesta = json({ success: true, restored: 1, items: [{ title: 'Remera', status: 'sin_stock' }] });
    expect(await recuperarCarrito({ tipo: 'pedido', r: R }, {})).toMatchObject({ ok: true, aviso: { detalles: [{ texto: 'Remera: sin stock por ahora.' }] } });
    expect(pedidos[0].url).toBe('https://api.test/api/v2/cart/recover_order');
    expect(JSON.parse(String(pedidos[0].init.body))).toEqual({ r: R });
  });

  it('pedido ya pago: no agrega nada y lo dice', async () => {
    respuesta = json({ success: false, code: 'pedido_ya_pagado', items: [] }, 409);
    expect(await recuperarCarrito({ tipo: 'pedido', r: R }, {})).toMatchObject({ ok: true, aviso: { titulo: 'Ese pedido ya está pago' } });
  });

  it('sin token no pide nada', async () => {
    expect(await recuperarCarrito(null, {})).toMatchObject({ ok: true, aviso: avisoDelError('link_invalido') });
    expect(pedidos).toHaveLength(0);
  });
});

it('ningún pedido del carrito se guarda en la caché: sería el de otra persona', async () => {
  respuesta = json({ success: true, items: [] });
  await armarCarrito({ items: '501:1' }, {});
  await recuperarCarrito({ tipo: 'pedido', r: R }, {});
  await recuperarCarrito({ tipo: 'carrito', r: R }, {});
  expect(pedidos.map((p) => p.init.cache)).toEqual(['no-store', 'no-store', 'no-store']);
});

describe('redirigirAlRecupero', () => {
  const ir = (query: string) => redirigirAlRecupero(new Request(`https://t.test/ordenes/9/recuperar${query}`), 'pedido');

  it('el token pasa a una cookie; la campaña sigue en la URL', () => {
    const res = ir(`?r=${R}&utm_source=mail&utm_campaign=x`);
    expect(res.status).toBe(302);
    expect(res.headers.get('Location')).toBe('/carrito/recuperar?utm_source=mail&utm_campaign=x');
    expect(res.headers.get('Cache-Control')).toContain('no-store');
    const cookie = res.headers.get('Set-Cookie')!;
    expect(cookie).toMatch(/HttpOnly/);
    expect(leerRecupero(decodeURIComponent(cookie.split(/[=;]/)[1]))).toEqual({ tipo: 'pedido', r: R });
  });

  it.each(['', '?r=', '?r=a%0d%0aSet-Cookie:x', '?r=%3Cscript%3E'])('sin un token válido (%j) borra la cookie', (q) => {
    const res = ir(q);
    expect(res.headers.get('Location')).toBe('/carrito/recuperar');
    expect(res.headers.get('Set-Cookie')).toContain('Max-Age=0');
  });

  it('una cookie tocada no vale', () => {
    for (const v of [undefined, '', 'x', `otro:${R}`, 'carrito:<>']) expect(leerRecupero(v)).toBeNull();
  });
});

describe('avisos', () => {
  it('entró todo: nada que decir', () => expect(avisoDeLosProductos([{ status: 'agregado', title: 'A' }])).toBeNull());

  it('dice qué pasó con cada uno', () => {
    const a = avisoDeLosProductos([
      { status: 'agregado', title: 'A' },
      { status: 'cantidad_ajustada', title: 'B', properties: ['Azul', 'M'], quantity: 1, requested: 3 },
      { status: 'sin_stock', title: 'C' },
      { status: 'no_disponible', title: 'D' },
      { status: 'no_disponible', title: null },
      { status: 'no_disponible', title: null },
      { status: 'gift_card', title: 'Gift Card', slug: 'gift-card' },
      { status: 'cantidad_ajustada', title: 'E', quantity: 99, requested: 200, reason: 'maximo_por_producto' },
    ], true);
    expect(a).toEqual({
      titulo: 'Algunos productos no están como los pedías',
      detalles: [
        { texto: 'B (Azul / M): quedó 1 de 3.' },
        { texto: 'C: sin stock por ahora.' },
        { texto: 'D: ya no está disponible.' },
        { texto: 'Gift Card: elegila desde su página, con los datos de quien la recibe.', href: '/productos/gift-card' },
        { texto: 'E: quedaron 99, el máximo por producto.' },
        { texto: '2 productos ya no están disponibles.' },
        { texto: 'El link traía más productos de los que se pueden agregar juntos.' },
      ],
    });
  });

  it('no entró ninguno', () => expect(avisoDeLosProductos([{ status: 'sin_stock', title: 'C' }])?.titulo).toBe('No pudimos agregar los productos'));
});

it('destinoDelLink: el carrito con la campaña y sin los productos', () => {
  expect(destinoDelLink({ items: '501:1', utm_source: 'crm', gclid: 'g', fbclid: ['f'], x: '1' })).toBe('/carrito?utm_source=crm&gclid=g&fbclid=f');
  expect(destinoDelLink({ items: '501:1' })).toBe('/carrito');
});
