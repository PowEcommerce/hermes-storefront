import { HermesApiError } from '@hermesecommerce/storefront';
import { NextRequest } from 'next/server';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

/** El panel, dibujado sin navegador: los efectos corren cuando cambia lo que miran. */
const hooks = vi.hoisted(() => {
  const h = { celdas: [] as unknown[], n: 0, pendientes: [] as Array<() => void> };
  const celda = (inicial: () => unknown) => {
    const i = h.n++;
    if (!(i in h.celdas)) h.celdas[i] = inicial();
    return i;
  };
  type Efecto = { deps?: unknown[]; soltar?: void | (() => void) };
  const propios = {
    useRef: (v: unknown) => h.celdas[celda(() => ({ current: v }))],
    useState: (v: unknown) => {
      const i = celda(() => v);
      return [h.celdas[i], (x: unknown) => void (h.celdas[i] = x)];
    },
    useEffect: (f: () => void | (() => void), deps?: unknown[]) => {
      const e = h.celdas[celda(() => ({}))] as Efecto;
      if (deps && e.deps && deps.every((d, i) => Object.is(d, e.deps![i]))) return;
      h.pendientes.push(() => {
        e.soltar?.();
        e.deps = deps;
        e.soltar = f();
      });
    },
  };
  return { h, propios };
});
vi.mock('react', async (real) => ({ ...(await real<typeof import('react')>()), ...hooks.propios }));
vi.mock('next/navigation', () => ({ useRouter: () => ({ push: () => {} }) }));
vi.mock('../lib/hooks', () => ({ useBloquearScroll: () => {}, useCerrarConEscape: () => {} }));
const medir = vi.hoisted(() => ({ trackSearch: vi.fn(), trackSearchClick: vi.fn() }));
vi.mock('@hermesecommerce/storefront/search', async (real) => ({ ...(await real<object>()), ...medir }));
const catalog = vi.hoisted(() => ({ searchEnabled: vi.fn(), suggest: vi.fn() }));
vi.mock('../lib/hermes', () => ({ hermes: { catalog } }));

import { GET } from '../app/api/buscador/sugerencias/route';
import { SearchPanel } from '../components/header/SearchPanel';

const VACIA = { terms: [], categories: [], brands: [], attrs: [], products: [], total: 0, corrected_query: null, understood: null, redirect: null, attribution_token: 't', explain: null };
const pedir = (q: string) => GET(new NextRequest(`https://tienda.test/api/buscador/sugerencias?q=${q}`));

beforeEach(() => {
  catalog.searchEnabled.mockResolvedValue(true);
  vi.spyOn(console, 'error').mockImplementation(() => {});
});
afterEach(() => {
  vi.unstubAllGlobals();
  vi.useRealTimers();
  vi.restoreAllMocks();
  vi.clearAllMocks();
});

describe('GET /api/buscador/sugerencias', () => {
  it('si Hermes no contesta, 503: no es lo mismo que no encontrar nada', async () => {
    catalog.suggest.mockRejectedValue(new HermesApiError({ status: 502, message: 'caída', request: { method: 'GET', path: '/api/v2/search/suggest' } }));
    const falla = await pedir('rem');
    expect(falla.status).toBe(503);
    expect(await falla.json()).toEqual({ error: 'No pudimos buscar.' });
    catalog.suggest.mockResolvedValue(VACIA);
    const nada = await pedir('zzz');
    expect([nada.status, (await nada.json()).total]).toEqual([200, 0]);
  });

  it('sin la app, 404', async () => {
    catalog.searchEnabled.mockResolvedValue(false);
    expect((await pedir('rem')).status).toBe(404);
  });
});

describe('el panel del buscador', () => {
  // eslint-disable-next-line @typescript-eslint/no-explicit-any -- nodos de React de cualquier forma
  type Nodo = { type?: unknown; props?: Record<string, any> };
  const nodos = (n: unknown): Array<Nodo | string> =>
    Array.isArray(n) ? n.flatMap(nodos) : typeof n === 'string' ? [n] : n && typeof n === 'object' ? [n as Nodo, ...nodos((n as Nodo).props?.children)] : [];
  const panel = { masBuscado: [], destacadas: { titulo: '', items: [] }, minCaracteres: 2 };
  const dibujar = () => {
    hooks.h.n = 0;
    const arbol = nodos(SearchPanel({ abierto: true, categorias: [], buscador: panel, onClose: () => {} }));
    hooks.h.pendientes.splice(0).forEach((f) => f());
    return { texto: arbol.filter((n) => typeof n === 'string').join(' '), campo: arbol.find((n) => typeof n === 'object' && n.type === 'input') as Nodo };
  };
  /** Escribe, espera la respuesta y devuelve lo que se lee. */
  const escribir = async (q: string, ms = 2000) => {
    dibujar().campo.props!.onChange({ target: { value: q } });
    dibujar();
    await vi.advanceTimersByTimeAsync(ms);
    dibujar();
    await vi.advanceTimersByTimeAsync(ms);
    return dibujar().texto;
  };
  const responde = vi.fn();

  beforeEach(() => {
    hooks.h.celdas = [];
    vi.useFakeTimers();
    vi.stubGlobal('fetch', responde);
    vi.stubGlobal('document', { addEventListener: () => {}, removeEventListener: () => {} });
  });

  it('si no se pudo buscar lo dice, sin «no encontramos» y sin medir una búsqueda vacía', async () => {
    for (const mal of [async () => Response.json({ error: 'x' }, { status: 503 }), async () => { throw new TypeError('sin red'); }]) {
      hooks.h.celdas = [];
      responde.mockImplementation(mal);
      const texto = await escribir('rem');
      expect(texto).toContain('No pudimos buscar. Probá de nuevo.');
      expect(texto).not.toContain('No encontramos');
    }
    expect(medir.trackSearch).not.toHaveBeenCalled();
  });

  it('con otra letra prueba de nuevo, y sin resultados lo dice y se mide', async () => {
    responde.mockResolvedValueOnce(Response.json({}, { status: 503 }));
    expect(await escribir('rem')).toContain('No pudimos buscar');
    expect(await escribir('reme', 0)).not.toContain('No pudimos buscar');
    responde.mockResolvedValue(Response.json(VACIA));
    const texto = await escribir('remez');
    expect(texto).toContain('No encontramos resultados para “');
    expect(texto).not.toContain('No pudimos buscar');
    expect(medir.trackSearch).toHaveBeenCalledTimes(1);
  });
});
