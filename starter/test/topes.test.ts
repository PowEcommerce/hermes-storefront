// Cuánto se espera a cada pedido. Sin tope, con la API lenta la página no sale;
// y un corte es una falla, nunca un «no existe».
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('server-only', () => ({}));
// lib/hermes.ts arma el cliente al importarse.
vi.hoisted(() => void Object.assign(process.env, { HERMES_TENANT: 'marca', HERMES_PUBLIC_TOKEN: 'pst_x' }));
// Ver test/hermes.test.ts.
vi.mock('@hermesecommerce/storefront/next', async () => ({
  createStorefrontClient: (await import('@hermesecommerce/storefront')).createStorefrontClient,
}));

import { pedirALaApi } from '../lib/api-directa';
import { armarCarrito } from '../lib/carrito-por-link';
import { categoryProductsForBlocks, getBloquesDeCategoria, getHomeBlocks, getLanding } from '../lib/content';
import { esNoEncontrado, esPasajero } from '../lib/errors';
import { hermes } from '../lib/hermes';
import { medidasDeFoto } from '../lib/medidas';
import { pedirRedireccion } from '../lib/redirecciones';

vi.mock('../lib/canvas', () => ({ productosDeLosCanvas: () => ({ skus: [], categorias: new Map([['jeans', 4]]) }) }));

const pedidos: { url: string; init: RequestInit }[] = [];
/** Una API que nunca contesta (o que contesta esto). */
let responde: () => Promise<Response>;
const nunca = () => new Promise<Response>(() => {});
/** Los topes en ms, por la señal que los lleva: el reloj de `AbortSignal.timeout` no se puede adelantar. */
const topes = new Map<unknown, number>();

beforeEach(() => {
  pedidos.length = 0;
  topes.clear();
  responde = nunca;
  vi.stubGlobal('fetch', (url: string, init: RequestInit) => {
    pedidos.push({ url: String(url), init });
    return responde();
  });
  vi.spyOn(AbortSignal, 'timeout').mockImplementation((ms) => {
    const { signal } = new AbortController();
    topes.set(signal, ms);
    return signal;
  });
  vi.spyOn(console, 'error').mockImplementation(() => {});
  vi.useFakeTimers();
});
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

/** Cómo terminó: el valor, el error, o `esperando`. */
async function a<T>(ms: number, p: Promise<T>): Promise<unknown> {
  let fin: unknown = 'esperando';
  p.then((v) => (fin = v), (e: unknown) => (fin = e));
  await vi.advanceTimersByTimeAsync(ms);
  return fin;
}

describe('los pedidos del SDK', () => {
  it('una lectura que no contesta se corta: es una falla pasajera, no un «no existe»', async () => {
    const p = hermes.catalog.product('remera');
    expect(await a(5900, p)).toBe('esperando');
    const e = await a(200, p);
    expect([esPasajero(e), esNoEncontrado(e)]).toEqual([true, false]);
    // Una landing o una página que no existe es `null`: un corte, no.
    expect(esPasajero(await a(6100, hermes.content.landing('x')))).toBe(true);
    expect(esPasajero(await a(6100, getLanding('y')))).toBe(true);
    expect(esPasajero(await a(6100, hermes.content.staticContent('x')))).toBe(true);
  });

  it('el tope cubre también el cuerpo: los encabezados solos no alcanzan', async () => {
    responde = async () => new Response(new ReadableStream({ start: (c) => c.enqueue(new TextEncoder().encode('{"slug":')) }), { status: 200 });
    const p = hermes.catalog.product('remera');
    expect(await a(5900, p)).toBe('esperando');
    expect(esPasajero(await a(200, p))).toBe(true);
    // Y si se corta por la mitad, igual.
    responde = async () => new Response(new ReadableStream({ start: (c) => c.error(new Error('corte')) }));
    expect(esPasajero(await a(0, hermes.catalog.product('remera')))).toBe(true);
  });

  it('no lleva `signal`: con él, la página y sus metadatos harían el mismo pedido dos veces', async () => {
    await a(0, hermes.catalog.product('remera'));
    expect(pedidos[0].init.signal).toBeUndefined();
  });

  it('las escrituras del carrito no se cortan', async () => {
    expect(await a(60_000, hermes.cart.addLine('crt_x', { variant_id: 1, quantity: 1 }))).toBe('esperando');
  });

  it('el que trae su propio tope, se queda con ése', async () => {
    const { signal } = new AbortController();
    expect(await a(60_000, hermes.catalog.products({}, { signal }))).toBe('esperando');
    expect(pedidos[0].init.signal).toBe(signal);
  });

  it('una respuesta a tiempo llega entera', async () => {
    responde = async () => Response.json({ slug: 'remera' });
    expect(await a(0, hermes.catalog.product('remera'))).toMatchObject({ slug: 'remera' });
    expect(vi.getTimerCount()).toBe(0);
  });
});

it.each<[string, number, () => Promise<unknown>]>([
  ['las redirecciones', 2500, () => pedirRedireccion('/vieja')],
  ['los pedidos directos, el que digan', 1234, () => pedirALaApi('x', {}, { timeoutMs: 1234 })],
  ['un carrito por link', 10_000, () => armarCarrito({ items: '1:1' }, {})],
  ['las medidas de una foto', 2000, () => medidasDeFoto('https://a.powcdn.com/1.jpg')],
  ['los productos de una categoría en un bloque', 3000, () => categoryProductsForBlocks({ sections: [], blocks: [] })],
])('%s: %i ms', async (_, ms, pedir) => {
  await a(0, pedir());
  expect(pedidos.map((p) => topes.get(p.init.signal))).toEqual([ms]);
});

it('los bloques de una categoría: 4000 ms', async () => {
  responde = async () => Response.json({ category_page_blocks: true });
  await a(0, getBloquesDeCategoria('jeans'));
  expect(pedidos.find((p) => p.url.endsWith('/category/jeans/page_blocks')) && [...topes.values()]).toEqual([4000]);
});

describe('la home con la API caída', () => {
  it('publicada, da error: la de respaldo quedaría guardada en lugar de la de la marca', async () => {
    vi.stubEnv('NODE_ENV', 'production');
    expect(esPasajero(await a(6100, getHomeBlocks()))).toBe(true);
  });

  it('en el build y en desarrollo sale igual, y también si la marca todavía no tiene permiso', async () => {
    vi.stubEnv('NODE_ENV', 'development');
    expect(await a(6100, getHomeBlocks())).toEqual({ sections: [], blocks: [] });
    vi.stubEnv('NODE_ENV', 'production');
    vi.stubEnv('NEXT_PHASE', 'phase-production-build');
    expect(await a(6100, getHomeBlocks())).toEqual({ sections: [], blocks: [] });
    vi.stubEnv('NEXT_PHASE', '');
    responde = async () => Response.json({ error: 'token' }, { status: 401 });
    expect(await a(0, getHomeBlocks())).toEqual({ sections: [], blocks: [] });
  });
});
