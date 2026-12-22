import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { runInNewContext } from 'node:vm';
import { GTM_GATEWAY_PATH, gtmFrom, gtmPurchaseFrom, gtmScript, trackGtmPurchase, type GtmSettings } from '../src/gtm';

const ID = 'GTM-ABC1234';
const conGtm = (gtm: unknown) => ({ checkout: { config: { gtm } } });
const DE_GOOGLE = `https://www.googletagmanager.com/gtm.js?id=${ID}`;
const HOSTEADA: GtmSettings = { containerId: ID, gatewayPath: GTM_GATEWAY_PATH };
const AFUERA: GtmSettings = { containerId: ID, gatewayPath: null };

describe('gtmFrom', () => {
  it('hosteada en Hermes: por la tienda; afuera: directo de Google', () => {
    expect(gtmFrom(conGtm(ID), { hosted: true })).toEqual(HOSTEADA);
    expect(gtmFrom(conGtm(` ${ID} `), { hosted: false })).toEqual(AFUERA);
  });
  it('sin contenedor (o con algo que no lo es): null', () => {
    for (const c of [
      null,
      undefined,
      'x',
      {},
      { checkout: null },
      { checkout: { config: null } },
      conGtm(null),
      conGtm(''),
      conGtm(7),
      conGtm('G-ABC123'),
      conGtm('gtm-abc'),
      conGtm("GTM-A');alert(1)//"),
      conGtm('GTM-A</script>'),
    ])
      expect(gtmFrom(c, { hosted: true })).toBeNull();
  });
});

/** Un navegador mínimo que corre el texto del script, el mismo que va en el HTML. */
function navegador(url = 'https://www.ejemplo.test/', { ocioso = true } = {}) {
  type S = { src?: string; onload?: (() => void) | null; onerror?: (() => void) | null };
  const pedidos: S[] = [];
  const oyentes = new Map<string, Set<(e: unknown) => void>>();
  const agregar = (s: S) => pedidos.push(s);
  const document = {
    createElement: () => ({}) as S,
    getElementsByTagName: () => [{ parentNode: { insertBefore: agregar } }],
    head: { appendChild: agregar },
  };
  const w: Record<string, any> = {
    document,
    location: new URL(url),
    setTimeout,
    clearTimeout,
    addEventListener: (n: string, f: (e: unknown) => void) => {
      if (!oyentes.has(n)) oyentes.set(n, new Set());
      oyentes.get(n)!.add(f);
    },
    removeEventListener: (n: string, f: (e: unknown) => void) => oyentes.get(n)?.delete(f),
  };
  if (ocioso) w.requestIdleCallback = (f: () => void) => setTimeout(f, 5);
  w.window = w;
  return {
    w,
    document,
    pedidos,
    srcs: () => pedidos.map((p) => p.src),
    correr: (texto: string) => runInNewContext(texto, w),
    gesto: (type: string, target: unknown = document) => [...(oyentes.get(type) ?? [])].forEach((f) => f({ type, target })),
    escuchando: () => [...oyentes.values()].reduce((n, s) => n + s.size, 0),
  };
}

describe('gtmScript', () => {
  beforeEach(() => void vi.useFakeTimers());
  afterEach(() => void vi.useRealTimers());

  it('no pide nada hasta el primer gesto; ahí, una sola vez y a la tienda', () => {
    const n = navegador();
    n.correr(gtmScript(HOSTEADA));
    vi.advanceTimersByTime(9000);
    expect(n.pedidos).toHaveLength(0);
    n.gesto('pointerdown');
    expect(n.pedidos).toHaveLength(0); // espera a que el navegador quede libre
    n.gesto('keydown');
    vi.advanceTimersByTime(60_000);
    expect(n.srcs()[0]).toBe(`/gtg/?id=${ID}`);
    expect(n.pedidos).toHaveLength(1);
    expect(n.escuchando()).toBe(0);
  });

  it('sin gestos, a los 10 segundos; y sin requestIdleCallback (Safari) también', () => {
    const n = navegador(undefined, { ocioso: false });
    n.correr(gtmScript(AFUERA));
    vi.advanceTimersByTime(9_999);
    expect(n.pedidos).toHaveLength(0);
    vi.advanceTimersByTime(10);
    expect(n.srcs()).toEqual([DE_GOOGLE]);
  });

  it('el scroll de un carrusel no cuenta; el de la página, sí', () => {
    const n = navegador();
    n.correr(gtmScript(AFUERA));
    n.gesto('scroll', {});
    vi.advanceTimersByTime(1000);
    expect(n.pedidos).toHaveLength(0);
    n.gesto('scroll');
    vi.advanceTimersByTime(1000);
    expect(n.pedidos).toHaveLength(1);
  });

  it('en /checkout, enseguida', () => {
    for (const [ruta, cuantos] of [['checkout', 1], ['checkout/vuelta?x=1', 1], ['checkouts', 0], ['producto/checkout', 0]] as const) {
      const n = navegador(`https://www.ejemplo.test/${ruta}`);
      n.correr(gtmScript(HOSTEADA));
      expect(n.pedidos, ruta).toHaveLength(cuantos);
    }
  });

  it('si llegó de una campaña, no espera el gesto: carga cuando el navegador queda libre', () => {
    for (const [q, cuantos] of [
      ['?gclid=x', 1],
      ['?a=1&gbraid=x', 1],
      ['?wbraid=x', 1],
      ['?fbclid=x', 1],
      ['?utm_source=mail', 1],
      ['?UTM_Campaign=x', 1],
      ['?color=rojo', 0],
      ['?no_gclid=x', 0],
      ['?q=utm_source', 0],
    ] as const) {
      const n = navegador(`https://www.ejemplo.test/remeras${q}`);
      n.correr(gtmScript(HOSTEADA));
      expect(n.pedidos, q).toHaveLength(0); // no frena el primer pintado
      vi.advanceTimersByTime(10);
      expect(n.pedidos, q).toHaveLength(cuantos);
      n.gesto('pointerdown');
      vi.advanceTimersByTime(60_000);
      expect(n.pedidos, q).toHaveLength(1);
    }
  });

  it('montado dos veces carga una sola; dos contenedores distintos, los dos', () => {
    for (const ruta of ['', 'checkout']) {
      const n = navegador(`https://www.ejemplo.test/${ruta}`);
      n.correr(gtmScript(HOSTEADA));
      n.correr(gtmScript(HOSTEADA));
      n.gesto('pointerdown');
      vi.advanceTimersByTime(60_000);
      expect(n.srcs(), ruta).toEqual([`/gtg/?id=${ID}`]);
      n.correr(gtmScript({ containerId: 'GTM-OTRO12', gatewayPath: null }));
      vi.advanceTimersByTime(60_000);
      expect(n.pedidos, ruta).toHaveLength(2);
    }
  });

  it('si el contenedor ya está en la página (pegado a mano), no lo carga', () => {
    const n = navegador();
    n.correr(gtmScript(HOSTEADA));
    n.w.google_tag_manager = { [ID]: {} };
    vi.advanceTimersByTime(60_000);
    expect(n.pedidos).toHaveLength(0);
  });

  it('lo que la tienda empujó antes queda, y en orden', () => {
    const n = navegador();
    n.w.dataLayer = [{ event: 'view_item' }];
    n.correr(gtmScript(HOSTEADA));
    n.w.dataLayer.push({ event: 'add_to_cart' });
    n.gesto('touchstart');
    vi.advanceTimersByTime(10);
    expect(n.w.dataLayer.map((e: { event: string }) => e.event)).toEqual(['view_item', 'add_to_cart', 'gtm.js']);
  });

  describe('si el gateway no trae GTM, lo pide a Google una sola vez', () => {
    const cargada = () => {
      const n = navegador('https://www.ejemplo.test/checkout');
      n.correr(gtmScript(HOSTEADA));
      return n;
    };
    it('falla (404, 502, bloqueador)', () => {
      const n = cargada();
      n.pedidos[0].onerror!();
      expect(n.srcs()).toEqual([`/gtg/?id=${ID}`, DE_GOOGLE]);
      expect(n.pedidos[0].onload).toBeNull();
      expect(n.pedidos[1].onerror).toBeUndefined();
    });
    it('contesta otra cosa (un 200 que no es GTM)', () => {
      const n = cargada();
      n.pedidos[0].onload!();
      vi.advanceTimersByTime(2000);
      expect(n.srcs()).toEqual([`/gtg/?id=${ID}`, DE_GOOGLE]);
    });
    it('anduvo (aunque se anote un poco después): no pide nada más', () => {
      const n = cargada();
      n.pedidos[0].onload!();
      vi.advanceTimersByTime(300);
      n.w.google_tag_manager = { [ID]: {} };
      vi.advanceTimersByTime(60_000);
      expect(n.pedidos).toHaveLength(1);
    });
  });

  it('en localhost, las previews y la dirección provisoria no mide, salvo con gtm_debug', () => {
    for (const host of ['http://localhost:3000', 'http://127.0.0.1:3000', 'http://[::1]:3000', 'https://mimarca.hermescdn.app', 'https://x--mimarca.hermescdn.app']) {
      for (const [q, cuantos] of [['', 0], ['?no_gtm_debug=1', 0], ['?gtm_debug=1', 1], ['?a=1&gtm_debug=x', 1]] as const) {
        const n = navegador(`${host}/checkout${q}`);
        n.correr(gtmScript(HOSTEADA));
        expect(n.pedidos, host + q).toHaveLength(cuantos);
        expect(n.w.dataLayer).toBeDefined(); // un push de la tienda no rompe
      }
    }
    const n = navegador('https://hermescdn.app.ejemplo.test/checkout');
    n.correr(gtmScript(HOSTEADA));
    expect(n.pedidos).toHaveLength(1);
  });

  it('skipPaths: la vista previa del editor no mide', () => {
    for (const [ruta, escucha] of [['/vista-previa', false], ['/vista-previa/', false], ['/', true], ['/vista', true]] as const) {
      const n = navegador(`https://www.ejemplo.test${ruta}?gtm_debug=1`);
      n.correr(gtmScript(HOSTEADA, { skipPaths: ['/vista-previa'] }));
      expect(n.escuchando() > 0, ruta).toBe(escucha);
    }
  });

  it.each([['de la tienda', HOSTEADA], ['directo de Google', AFUERA]])('con nonce, el script de GTM lleva el mismo (%s)', (_n, settings) => {
    const n = navegador();
    const atributos: Record<string, string>[] = [];
    n.w.document.currentScript = { nonce: 'abc123', getAttribute: () => null };
    n.w.document.createElement = () => {
      const a: Record<string, string> = {};
      atributos.push(a);
      return { setAttribute: (k: string, v: string) => void (a[k] = v) } as never;
    };
    n.correr(gtmScript(settings));
    n.gesto('pointerdown');
    vi.advanceTimersByTime(50);
    n.pedidos[0].onerror?.(); // el respaldo de Google también
    expect(atributos).toHaveLength(settings.gatewayPath ? 2 : 1);
    for (const a of atributos) expect(a).toEqual({ nonce: 'abc123' });
  });

  it('nada puede cerrar el <script>', () => {
    expect(gtmScript({ containerId: '</script>', gatewayPath: null })).toBe('');
    expect(gtmScript(HOSTEADA, { skipPaths: ['</script><script>alert(1)'] })).not.toMatch(/<\/|<script|<!--/i);
  });
});

describe('purchase en la vuelta del checkout', () => {
  const PAGA = { status: 'completed', payment_status: 'paid', order_id: 987, amount: 45999.9, currency: 'ARS' };

  it('sólo con la sesión pagada; con el id del pedido como transaction_id', () => {
    expect(gtmPurchaseFrom(PAGA)).toEqual({
      event: 'purchase',
      ecommerce: { transaction_id: '987', value: 45999.9, currency: 'ARS' },
    });
    for (const cambio of [
      { payment_status: 'pending' },
      { payment_status: 'failed' },
      { payment_status: 'canceled' },
      { payment_status: null },
      { status: 'open' },
      { status: 'expired' },
      { order_id: null },
      { amount: null },
      { amount: NaN },
      { currency: null },
    ])
      expect(gtmPurchaseFrom({ ...PAGA, ...cambio }), JSON.stringify(cambio)).toBeNull();
  });

  /** Una carga de la página: módulo nuevo (memoria vacía), storage compartido. */
  const storage = () => {
    const m = new Map<string, string>();
    return { getItem: (k: string) => m.get(k) ?? null, setItem: (k: string, v: string) => void m.set(k, v) };
  };
  const carga = async (local: unknown, sesion: unknown = storage(), dataLayer?: unknown) => {
    vi.resetModules();
    const w = { localStorage: local, sessionStorage: sesion, ...(dataLayer !== undefined ? { dataLayer } : {}) } as {
      dataLayer?: Array<Record<string, any>>;
    };
    vi.stubGlobal('window', w);
    const { trackGtmPurchase: medir } = await import('../src/gtm');
    return {
      medir,
      capa: () => w.dataLayer,
      arreglar: () => void (w.dataLayer = []),
      compras: () => (w.dataLayer ?? []).filter((e) => e.event === 'purchase'),
    };
  };
  const compra = gtmPurchaseFrom(PAGA)!;
  afterEach(() => void vi.unstubAllGlobals());

  it('una sola vez: ni el efecto repetido, ni recargar, ni otra pestaña', async () => {
    const local = storage();
    const a = await carga(local);
    expect(a.medir(compra)).toBe(true);
    expect(a.medir(compra)).toBe(false);
    expect(a.compras()).toHaveLength(1);
    expect(a.compras()[0]).toMatchObject(compra);
    a.compras()[0].eventCallback(); // GTM lo procesó
    const b = await carga(local);
    expect(b.medir(compra)).toBe(false);
    expect(b.compras()).toHaveLength(0);
    expect(b.medir({ ...compra, ecommerce: { ...compra.ecommerce, transaction_id: '988' } })).toBe(true);
  });

  it('si se fue antes de que GTM lo procesara, sale la próxima vez', async () => {
    const local = storage();
    await carga(local).then((a) => a.medir(compra));
    expect((await carga(local)).medir(compra)).toBe(true);
  });

  it('si ya lo midió la confirmación del checkout en esta pestaña, no lo repite', async () => {
    const sesion = storage();
    sesion.setItem('purchase-enviado-987', '1');
    expect((await carga(storage(), sesion)).medir(compra)).toBe(false);
  });

  it('limpia el ecommerce anterior, y si GTM no contesta sigue a los 2 segundos', async () => {
    const a = await carga(storage());
    a.medir(compra);
    expect(a.capa()).toEqual([
      { ecommerce: null },
      { ...compra, eventCallback: expect.any(Function), eventTimeout: 2000 },
    ]);
  });

  it('un push que tira: false, sin tirar, y sale la próxima vez', async () => {
    const local = storage();
    const roto = Object.assign([], { push: () => { throw new Error('tag roto'); } });
    const a = await carga(local, storage(), roto);
    expect(a.medir(compra)).toBe(false);
    a.arreglar();
    expect(a.medir(compra)).toBe(true);
    expect(a.compras()).toHaveLength(1);
  });

  it('un tag que tira después de recibir el purchase: no sale dos veces', async () => {
    const capa: Array<Record<string, any>> = [];
    capa.push = (...e) => {
      const n = Array.prototype.push.apply(capa, e);
      if (e[0].event === 'purchase') throw new Error('tag roto');
      return n;
    };
    const a = await carga(storage(), storage(), capa);
    expect(() => a.medir(compra)).not.toThrow();
    expect(a.medir(compra)).toBe(false);
    expect(a.compras()).toHaveLength(1);
  });

  it('un dataLayer que no es una lista: false, sin tirar ni pisarlo', async () => {
    const push = vi.fn();
    for (const raro of [{}, 'x', 7, { push }]) {
      const a = await carga(storage(), storage(), raro);
      expect(a.medir(compra)).toBe(false);
      expect(a.capa()).toBe(raro);
    }
    expect(push).not.toHaveBeenCalled();
  });

  it('sin storage (bloqueado) o en el servidor no tira', async () => {
    const roto = { getItem: () => { throw new Error('bloqueado'); }, setItem: () => { throw new Error('bloqueado'); } };
    const a = await carga(roto, roto);
    expect(a.medir(compra)).toBe(true);
    expect(() => a.compras()[0].eventCallback()).not.toThrow();
    vi.unstubAllGlobals();
    expect(trackGtmPurchase(compra)).toBe(false);
  });
});
