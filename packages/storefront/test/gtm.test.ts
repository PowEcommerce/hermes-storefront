import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { runInNewContext } from 'node:vm';
import { GTM_GATEWAY_PATH, gtmFrom, gtmScript, type GtmSettings } from '../src/gtm';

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
    for (const host of ['http://localhost:3000', 'http://127.0.0.1:3000', 'https://mimarca.hermescdn.app', 'https://x--mimarca.hermescdn.app']) {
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

  it('nada puede cerrar el <script>', () => {
    expect(gtmScript({ containerId: '</script>', gatewayPath: null })).toBe('');
    expect(gtmScript(HOSTEADA, { skipPaths: ['</script><script>alert(1)'] })).not.toMatch(/<\/|<script|<!--/i);
  });
});
