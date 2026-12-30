import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createStorefrontClient } from '../src/client';
import { hermesCache, rutaDeLaClave } from '../src/opennext';

const { incrementalCache: real, tagCache, queue } = hermesCache();
/** Se guarda por detrás: acá se espera, para mirar cómo quedó. */
const incrementalCache = {
  ...real,
  set: async (...a: Parameters<typeof real.set>) => {
    await real.set(...a);
    await esperar();
  },
};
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
    await incrementalCache.set('/index', pagina('v1'));
    expect(await tagCache.isStale(['nunca-visto'], 1)).toBe(true);
    await queue.send({ MessageBody: { host: 'a.com', url: '/' } });
    await esperar();
  });

  it('apagada desde el hosting: no usa ni guarda copias, y vuelve sola', async () => {
    await incrementalCache.set('/index', pagina('v1'));
    masTarde(11_000);
    const prendida = hosting.estados.getMockImplementation() as (t: string[]) => Promise<unknown>;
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

  it('una dirección que no existe: un minuto en el centro de datos, y nada en el hosting', async () => {
    const no = { ...(pagina('no está', 'landings', 3600) as object), meta: { status: 404, headers: { 'x-next-cache-tags': 'landings' } } } as never;
    await incrementalCache.set('/pages/inventada', no);
    expect(hosting.guardar).not.toHaveBeenCalled();
    expect([...colo.values()][0].headers.get('cache-control')).toBe('max-age=60');
    expect(await html('/pages/inventada')).toBe('no está');
  });

  describe('una página que se dio de baja, con dos centros de datos', () => {
    const con = (status: number) => ({ ...(pagina(`un ${status}`, 'landings', 3600) as object), meta: { status, headers: { 'x-next-cache-tags': 'landings' } } }) as never;
    let deA: Map<string, Response>;
    let deB: Map<string, Response>;
    /** Las dos tienen la 200; se purga, y A la rearma con ese status. */
    const despublicar = async (status: number) => {
      await incrementalCache.set('/pages/x', pagina('publicada', 'landings', 3600));
      deA = colo;
      deB = new Map([...colo].map(([k, r]) => [k, r.clone()]));
      masTarde(1_000);
      await tagCache.writeTags([{ tag: 'landings', stale: Date.now(), expire: Date.now() + 1e12 }]);
      masTarde(1_000);
      await incrementalCache.set('/pages/x', con(status));
    };

    it.each([404, 308])('un %i borra la del hosting: no vuelve en ningún lado', async (status) => {
      await despublicar(status);
      expect(paginas.size).toBe(0);
      // Vence la de A, B todavía tiene la suya, y C nunca la tuvo.
      masTarde(120_000);
      deA.clear();
      for (const c of [deA, deB, new Map<string, Response>()]) {
        colo = c;
        expect(await html('/pages/x')).toBeNull();
      }
    });

    it('un error no la borra: no se sabe si se dio de baja', async () => {
      await despublicar(500);
      expect(await html('/pages/x')).toBe('publicada');
      pedido = { hermesFalla: true };
      await incrementalCache.set('/pages/x', con(404));
      expect(paginas.size).toBe(1);
      expect(await html('/pages/x')).toBe('publicada');
    });

    it('sólo vencida por tiempo, la del centro de datos se sigue sirviendo mientras se rearma', async () => {
      await incrementalCache.set('/pages/x', pagina('v1', 'landings', 60));
      paginas.clear();
      masTarde(90_000);
      expect(await html('/pages/x')).toBe('v1');
    });
  });

  it('dos instancias: la que no se enteró de la purga no deja lo viejo guardado como nuevo', async () => {
    vi.resetModules();
    const otra = (await import('../src/opennext')).hermesCache();
    // B sabe de antes que `home` no se purgó.
    await otra.tagCache.isStale(['home'], Date.now());
    masTarde(6_000);
    // A purga. B arma la página recién después, con lo que sabía.
    await tagCache.writeTags([{ tag: 'home', stale: Date.now(), expire: Date.now() + 1e12 }]);
    masTarde(1_000);
    await otra.incrementalCache.get('/index');
    expect(await otra.tagCache.isStale(['home'], Date.now() - 2_000)).toBe(false); // todavía no se enteró
    await otra.incrementalCache.set('/index', pagina('precio viejo'));
    await esperar();
    // Para A (y para B, apenas pregunte) esa página es vieja: se rearma.
    masTarde(1_000, true);
    const c = (await incrementalCache.get('/index')) as any;
    expect(await tagCache.isStale(['home'], c.lastModified)).toBe(true);
    masTarde(10_000);
    expect(await otra.tagCache.isStale(['home'], c.lastModified)).toBe(true);
  });

  it('la que se rearma por detrás pregunta de nuevo por los tags: sale bien de una', async () => {
    vi.resetModules();
    const otra = (await import('../src/opennext')).hermesCache();
    await otra.tagCache.isStale(['home'], Date.now());
    masTarde(3_000);
    const antes = Date.now() - 1_000;
    await tagCache.writeTags([{ tag: 'home', stale: Date.now(), expire: Date.now() + 1e12 }]);
    masTarde(1_000);
    expect(await otra.tagCache.isStale(['home'], antes)).toBe(false);
    pedido = { isISRRevalidation: true };
    await otra.incrementalCache.get('/index');
    const preguntas = hosting.estados.mock.calls.length;
    expect(await otra.tagCache.isStale(['home'], antes)).toBe(true);
    expect(await otra.tagCache.isStale(['home'], antes)).toBe(true);
    // Una vez en todo el pedido, no por cada dato.
    expect(hosting.estados.mock.calls.length - preguntas).toBeLessThanOrEqual(1);
  });

  it('la ruta de una clave de Next', () => {
    const k = `/route-cache/APP_PAGE/${'a'.repeat(64)}/$`;
    expect(rutaDeLaClave(`${k}/index`)).toBe('/');
    expect(rutaDeLaClave(`${k}/pages/x`)).toBe('/pages/x');
    expect(rutaDeLaClave('index')).toBe('/');
    expect(rutaDeLaClave('/pages/x')).toBe('/pages/x');
  });
});

describe('el hosting no contesta', () => {
  const nunca = () => new Promise<never>(() => {});
  /** Una visita que mira la página, sus tags y cinco datos, y guarda. */
  const visita = async (c: ReturnType<typeof hermesCache>) => {
    pedido = {};
    const t = performance.now();
    await c.incrementalCache.get('/index');
    await c.tagCache.isStale(['home', 'header'], 1);
    for (let i = 0; i < 5; i++) await c.tagCache.isStale([`dato-${i}`], 1);
    await c.incrementalCache.set('/index', pagina('v'));
    return performance.now() - t;
  };
  let c: ReturnType<typeof hermesCache>;
  beforeEach(async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {});
    vi.resetModules();
    c = (await import('../src/opennext')).hermesCache();
  });

  it('colgado: lo espera UNA visita (1 s); las demás siguen de largo, y vuelve solo', async () => {
    const bien = { leer: hosting.leer.getMockImplementation()!, estados: hosting.estados.getMockImplementation()! };
    for (const f of Object.values(hosting)) f.mockImplementation(nunca);
    expect(await visita(c)).toBeLessThan(1_500);
    for (let i = 0; i < 20; i++) expect(await visita(c)).toBeLessThan(100);
    masTarde(11_000);
    // La sonda va por detrás: tampoco ésta espera.
    expect(await visita(c)).toBeLessThan(100);
    await esperar();
    hosting.leer.mockImplementation(bien.leer);
    hosting.estados.mockImplementation(bien.estados);
    hosting.guardar.mockImplementation(async (k: string, texto: string, d: { en: number }) => (paginas.set(k, { texto, en: d.en }), true));
    masTarde(11_000);
    await visita(c);
    await esperar();
    await visita(c);
    await esperar();
    pedido = {};
    expect(((await c.incrementalCache.get('/index')) as any)?.value.html).toBe('v');
  }, 20_000);

  it('lento pero sin colgarse: una visita no lo espera más de 2 s en total', async () => {
    vi.useRealTimers();
    for (const n of ['leer', 'estados']) hosting[n].mockImplementation(() => new Promise((ok) => setTimeout(() => ok(n === 'leer' ? null : []), 800)));
    expect(await visita(c)).toBeLessThan(2_500);
    expect(await visita(c)).toBeLessThan(100);
  }, 20_000);

  it('siempre lento (menos de 1 s): a las pocas visitas se da por caído, y vuelve cuando contesta rápido', async () => {
    vi.useRealTimers();
    let demora = 600;
    const lento = () => new Promise((ok) => setTimeout(() => ok(null), demora));
    hosting.leer.mockImplementation(lento);
    const ver = async (i: number) => {
      pedido = {};
      const t = performance.now();
      await c.incrementalCache.get(`/pages/${i}`);
      return performance.now() - t;
    };
    for (let i = 0; i < 5; i++) expect(await ver(i)).toBeGreaterThan(500);
    for (let i = 5; i < 15; i++) expect(await ver(i)).toBeLessThan(100);
    // La sonda también tiene que volver rápido.
    const estados = hosting.estados.getMockImplementation() as (t: string[]) => Promise<unknown>;
    hosting.estados.mockImplementation(async (t: string[]) => (await lento(), estados(t)));
    const ahora = Date.now();
    const reloj = vi.spyOn(Date, 'now');
    reloj.mockImplementation(() => performance.now() - t0 + ahora + 11_000);
    const t0 = performance.now();
    await ver(20);
    await esperar();
    expect(await ver(21)).toBeLessThan(100);
    demora = 0;
    reloj.mockImplementation(() => performance.now() - t0 + ahora + 30_000);
    await ver(22);
    await esperar();
    hosting.leer.mockResolvedValue({ texto: JSON.stringify(pagina('volvió')), en: ahora });
    pedido = {};
    expect(((await c.incrementalCache.get('/pages/23')) as any)?.value.html).toBe('volvió');
  }, 20_000);

  it('guardar no demora la visita', async () => {
    hosting.guardar.mockImplementation(nunca);
    expect(await visita(c)).toBeLessThan(200);
  });
});
