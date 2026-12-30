import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createStorefrontClient } from '../src/client';
import { hermesCache, rutaDeLaClave } from '../src/opennext';

const { incrementalCache, tagCache, queue } = hermesCache();
const g = globalThis as Record<string | symbol, any>;
const CONTEXTO = Symbol.for('__cloudflare-context__');
let hoy = 1_800_000_000_000;

let colo: Map<string, Response>;
let paginas: Map<string, { texto: string; en: number }>;
let purgados: Map<string, [number | null, number | null]>;
let pendientes: Promise<unknown>[];
let pedido: Record<string, unknown>;
let hosting: Record<string, ReturnType<typeof vi.fn>>;

const pagina = (html: string, tags = 'home', revalidate: number | false = 60) =>
  ({ type: 'app', html, revalidate, meta: { headers: { 'x-next-cache-tags': tags } } }) as never;
const esperar = async () => {
  while (pendientes.length) await pendientes.shift();
};
/** Otro pedido, más tarde y (si se pide) en otro centro de datos. */
const masTarde = (ms: number, otroColo = false) => {
  vi.setSystemTime(Date.now() + ms);
  pedido = {};
  if (otroColo) colo.clear();
};
const html = async (key: string) => ((await incrementalCache.get(key)) as any)?.value.html ?? null;

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date'] });
  // Cada test arranca un día después: los tags recordados del anterior ya no valen.
  vi.setSystemTime((hoy += 86_400_000));
  colo = new Map();
  paginas = new Map();
  purgados = new Map();
  pendientes = [];
  pedido = {};
  hosting = {
    leer: vi.fn(async (k: string) => paginas.get(k) ?? null),
    guardar: vi.fn(async (k: string, texto: string, d: { en: number }) => (paginas.set(k, { texto, en: d.en }), true)),
    borrar: vi.fn(async (k: string) => void paginas.delete(k)),
    estados: vi.fn(async (ts: string[]) => ts.filter((t) => purgados.has(t)).map((t) => [t, ...purgados.get(t)!])),
    purgar: vi.fn(async (ms: any[]) => {
      for (const m of ms) purgados.set(m.tag, [m.stale ?? null, m.expire ?? null]);
      return ms.length;
    }),
    revalidar: vi.fn(async () => {}),
  };
  g[CONTEXTO] = { env: { HERMES_CACHE: hosting, HERMES_DEPLOYMENT_ID: '7' }, ctx: { waitUntil: (p: Promise<unknown>) => pendientes.push(p) } };
  g.__openNextAls = { getStore: () => pedido };
  g.caches = {
    open: async () => ({
      match: async (k: string) => colo.get(k)?.clone(),
      put: async (k: string, r: Response) => void colo.set(k, r),
      delete: async (k: string) => colo.delete(k),
    }),
  };
});

afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
  delete g[CONTEXTO];
  delete g.__openNextAls;
  delete g.caches;
});

describe('hermesCache', () => {
  it('guarda una página y la sirve desde el mismo centro de datos y desde otro', async () => {
    expect(await html('/index')).toBeNull();
    await incrementalCache.set('/index', pagina('v1'));
    expect(await html('/index')).toBe('v1');
    expect(hosting.leer).toHaveBeenCalledTimes(1);
    masTarde(1_000, true);
    expect(await html('/index')).toBe('v1');
    expect(hosting.guardar.mock.calls[0][2]).toMatchObject({ ruta: '/', tags: ['home'] });
  });

  it('purga blanda: la página queda vieja (no vencida) y el dato se vuelve a pedir', async () => {
    await incrementalCache.set('/index', pagina('v1'));
    await incrementalCache.set('dato', { tags: ['home'], revalidate: 3600 } as never, 'fetch');
    masTarde(1_000);
    expect(await incrementalCache.get('dato', 'fetch')).not.toBeNull();
    const desde = ((await incrementalCache.get('/index')) as any).lastModified;
    await tagCache.writeTags([{ tag: 'home', stale: Date.now(), expire: Date.now() + 1e9 }]);
    expect(await tagCache.isStale(['home'], desde)).toBe(true);
    expect(await tagCache.hasBeenRevalidated(['home'], desde)).toBe(false);
    expect(await html('/index')).toBe('v1');
    expect(await incrementalCache.get('dato', 'fetch')).toBeNull();
  });

  it('purga dura: la página vence ya', async () => {
    await incrementalCache.set('/index', pagina('v1'));
    masTarde(1_000);
    const desde = Date.now() - 1_000;
    await tagCache.writeTags([{ tag: 'home', stale: Date.now(), expire: Date.now() }]);
    expect(await tagCache.hasBeenRevalidated(['home'], desde)).toBe(true);
  });

  it('otra instancia se entera de la purga en 10 segundos, y toma la página ya rearmada', async () => {
    await incrementalCache.set('/index', pagina('v1'));
    await html('/index');
    masTarde(1_000);
    // Otra instancia purga y rearma: acá sólo cambia lo que guarda el hosting.
    purgados.set('home', [Date.now(), null]);
    const [clave] = [...paginas.keys()];
    paginas.set(clave, { texto: JSON.stringify(pagina('v2')), en: Date.now() + 500 });
    masTarde(10_000);
    expect(await html('/index')).toBe('v2');
  });

  it('una purga que llega mientras la página se arma la deja vieja', async () => {
    await html('/index'); // empieza el pedido
    const mitad = Date.now() + 500;
    vi.setSystemTime(mitad + 500);
    await incrementalCache.set('/index', pagina('a medio camino'));
    const c = (await incrementalCache.get('/index')) as any;
    expect(c.lastModified).toBeLessThan(mitad);
  });

  it('no pisa la copia buena con una página armada con la API caída', async () => {
    await incrementalCache.set('/index', pagina('buena'));
    masTarde(61_000);
    vi.spyOn(globalThis, 'fetch').mockResolvedValue(new Response('{}', { status: 503 }));
    await createStorefrontClient({ tenant: 'mi-marca' }).content.landings().catch(() => null);
    await incrementalCache.set('/index', pagina('sin menú'));
    expect(await html('/index')).toBe('buena');
    // Sin una anterior, se guarda pero por un ratito.
    await incrementalCache.set('/pages/x', pagina('sin menú', 'landings', 3600));
    expect(((await incrementalCache.get('/pages/x')) as any).value.revalidate).toBe(15);
  });

  it('un 404 de la API no es una falla', async () => {
    vi.spyOn(globalThis, 'fetch').mockResolvedValue(new Response('{}', { status: 404 }));
    await createStorefrontClient({ tenant: 'mi-marca' }).content.landings().catch(() => null);
    expect(pedido.hermesFalla).toBeUndefined();
  });

  it('otra versión publicada arranca de cero', async () => {
    await incrementalCache.set('/index', pagina('v1'));
    g[CONTEXTO].env.HERMES_DEPLOYMENT_ID = '8';
    paginas.clear(); // el hosting pone la versión en la clave
    expect(await html('/index')).toBeNull();
  });

  it('los datos no van al hosting: sólo al centro de datos', async () => {
    await incrementalCache.set('dato', { tags: ['products'], revalidate: 60 } as never, 'fetch');
    expect(hosting.guardar).not.toHaveBeenCalled();
    expect([...colo.values()][0].headers.get('cache-control')).toBe('max-age=660');
  });

  it('con el hosting caído la tienda anda: se arma de nuevo', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {});
    for (const f of Object.values(hosting)) f.mockRejectedValue(new Error('caído'));
    expect(await html('/index')).toBeNull();
    await expect(incrementalCache.set('/index', pagina('v1'))).resolves.toBeUndefined();
    expect(await tagCache.isStale(['nunca-visto'], 1)).toBe(true);
    await queue.send({ MessageBody: { host: 'a.com', url: '/' } });
    await esperar();
  });

  it('apagada desde el hosting: no usa ni guarda copias, y vuelve sola', async () => {
    await incrementalCache.set('/index', pagina('v1'));
    masTarde(11_000);
    const prendida = hosting.estados.getMockImplementation()!;
    hosting.estados.mockResolvedValue(null);
    expect(await html('/index')).toBeNull();
    await incrementalCache.set('/index', pagina('v2'));
    expect(hosting.guardar).toHaveBeenCalledTimes(1);
    hosting.estados.mockImplementation(prendida);
    masTarde(11_000);
    expect(await html('/index')).toBe('v1');
  });

  it('sin el binding no hace nada', async () => {
    g[CONTEXTO].env = {};
    await incrementalCache.set('/index', pagina('v1'));
    expect(await incrementalCache.get('/index')).toBeNull();
    expect(await tagCache.isStale(['home'], 1)).toBe(false);
    await tagCache.writeTags(['home']);
    await queue.send({ MessageBody: { host: 'a.com', url: '/' } });
    expect(colo.size).toBe(0);
  });

  it('la ruta de una clave de Next', () => {
    const k = `/route-cache/APP_PAGE/${'a'.repeat(64)}/$`;
    expect(rutaDeLaClave(`${k}/index`)).toBe('/');
    expect(rutaDeLaClave(`${k}/pages/x`)).toBe('/pages/x');
    expect(rutaDeLaClave('index')).toBe('/');
    expect(rutaDeLaClave('/pages/x')).toBe('/pages/x');
  });
});
