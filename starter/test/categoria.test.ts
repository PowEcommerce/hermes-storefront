// La categoría y la ficha: qué dirección es la canónica, qué se indexa y que todo
// el HTML del backoffice sale sanitizado.
import { HermesApiError } from '@hermesecommerce/storefront';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('server-only', () => ({}));
vi.mock('next/headers', () => ({ headers: vi.fn(), cookies: vi.fn() }));
vi.mock('../lib/brand', () => ({ getBrand: async () => ({ name: 'Marca', logo: null }) }));
const SUCIO = '<p onclick="x()">Texto</p><script>alert(1)</script><img src="https://x.com/a.jpg" onerror="alert(1)"><a href="javascript:alert(1)">link</a>';
const m = vi.hoisted(() => ({ total: 24, fallaDeFiltros: null as unknown, pedidos: [] as Record<string, unknown>[] }));
vi.mock('../lib/hermes', () => ({
  hermes: {
    config: { get: async () => ({}) },
    reviews: { list: async () => null },
    api: { GET: async () => ({ data: {} }) },
    catalog: {
      filters: async () => {
        if (m.fallaDeFiltros) throw m.fallaDeFiltros;
        return { color: [{ display_name: 'Color', total: 3, specific: { description: 'AZUL' } }] };
      },
      categories: async () => ({ categories: [] }),
      products: async (q: Record<string, unknown>) => {
        m.pedidos.push(q);
        return {
          items: [],
          total: m.total,
          items_per_page: 12,
          category: { slug: 'jeans', name: 'Jeans', show_seo_text: true, seo_text: SUCIO, faqs: [{ question: '¿Talles?', answer: SUCIO }] },
        };
      },
      product: async () => ({ id: 1, slug: 'remera', title: 'Remera', description: SUCIO, solapas: [{ position: 1, title: 'Talles', html: SUCIO }] }),
    },
  },
}));

import Ficha from '../app/productos/[slug]/page';
import { metadatosDeCategoria, Plp } from '../components/plp/Plp';

/** Todo lo que un dibujo inyecta como HTML. */
function inyectado(x: unknown): string[] {
  if (Array.isArray(x)) return x.flatMap(inyectado);
  if (!x || typeof x !== 'object') return [];
  const { props } = x as { props?: { children?: unknown; dangerouslySetInnerHTML?: { __html: string } } };
  return [...(props?.dangerouslySetInnerHTML ? [props.dangerouslySetInnerHTML.__html] : []), ...inyectado(props?.children)];
}

beforeEach(() => {
  Object.assign(m, { total: 24, fallaDeFiltros: null, pedidos: [] });
  vi.stubEnv('CANONICAL_HOST', 'https://www.marca.com');
  vi.stubGlobal('fetch', async () => Promise.reject(new Error('sin red')));
  vi.spyOn(console, 'error').mockImplementation(() => {});
});
afterEach(() => {
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe('la canónica de una categoría', () => {
  const canonica = async (pagina: number, sp: Record<string, string>) =>
    String((await metadatosDeCategoria('jeans', pagina, sp)).alternates?.canonical).replace('https://www.marca.com', '');

  it('cada página es la suya; con filtros u orden, la categoría limpia', async () => {
    expect(await canonica(1, {})).toBe('/categorias/jeans');
    expect(await canonica(2, { utm_source: 'x' })).toBe('/categorias/jeans/pagina/2');
    for (const sp of [{ color: 'AZUL' }, { orden: 'nuevos' }] as Record<string, string>[])
      for (const pagina of [1, 2]) expect(await canonica(pagina, sp)).toBe('/categorias/jeans');
  });

  it('vacía no se indexa; con productos, sí', async () => {
    expect((await metadatosDeCategoria('jeans', 1, {})).robots).toBeUndefined();
    m.total = 0;
    expect((await metadatosDeCategoria('jeans', 1, {})).robots).toEqual({ index: false, follow: true });
  });
});

describe('los filtros de la URL', () => {
  const listar = (searchParams: Record<string, string>) => Plp({ slug: 'jeans', pagina: 1, searchParams });

  it('llegan a la API; lo que no es un filtro, no', async () => {
    await listar({ color: 'AZUL', orden: 'nuevos', cualquiera: 'x', utm_source: 'mail' });
    expect(m.pedidos).toHaveLength(1);
    expect(m.pedidos[0]).toMatchObject({ category: 'jeans', page_number: 1, multicolors: ['AZUL'] });
    expect(m.pedidos[0]).not.toHaveProperty('cualquiera');
    expect(m.pedidos[0]).not.toHaveProperty('utm_source');
  });

  it('si no se sabe cuáles son, es un error: nunca la categoría entera como si estuviera filtrada', async () => {
    m.fallaDeFiltros = new HermesApiError({ status: 0, message: 'no contestó', request: { method: 'GET', path: '/x' } });
    await expect(listar({ color: 'AZUL' })).rejects.toBe(m.fallaDeFiltros);
    expect(m.pedidos).toEqual([]);
  });

  it('sin filtros (aunque venga de una campaña), la página sale igual', async () => {
    m.fallaDeFiltros = new Error('caída');
    for (const sp of [{}, { orden: 'nuevos' }, { gclid: 'x', utm_source: 'mail' }] as Record<string, string>[]) expect(await listar(sp)).toBeTruthy();
    expect(m.pedidos).toHaveLength(3);
  });
});

describe('el HTML del backoffice sale sanitizado', () => {
  const limpio = (html: string[], cuantos: number) => {
    const suyos = html.filter((h) => h.includes('Texto'));
    expect(suyos).toHaveLength(cuantos);
    for (const h of suyos) expect(h).not.toMatch(/<script|onclick|onerror|javascript:/i);
  };

  it('en la ficha: la descripción y las solapas', async () => {
    const dibujo = await Ficha({ params: Promise.resolve({ slug: 'remera' }), searchParams: Promise.resolve({}) });
    limpio(inyectado(dibujo), 2);
  });

  it('en la categoría: el texto y las preguntas', async () => {
    limpio(inyectado(await Plp({ slug: 'jeans', pagina: 1, searchParams: {} })), 2);
  });
});
