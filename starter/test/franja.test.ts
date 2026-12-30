import { beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('server-only', () => ({}));
const m = vi.hoisted(() => ({ config: vi.fn(), pedir: vi.fn() }));
vi.mock('../lib/hermes', () => ({ hermes: { config: { get: m.config }, api: { GET: m.pedir } } }));

import { franjaDe, hayDisenos, todosLosBloques } from '../lib/franja';
import { getBloquesDeCategoria, getPreviewDeCategoria } from '../lib/content';

const texto = (id: number, extra: object = {}) => ({ id, type: 'PageBlock::RichText', body: `<p>${id}</p>`, ...extra });
const seccion = (i: number, slot: unknown, ...blocks: object[]) => ({ section_index: i, slot, blocks });
const RESPUESTA = {
  page_blocks: [seccion(0, 'top', texto(1)), seccion(1, 'bottom', texto(2)), seccion(2, 'top', texto(3))],
  hide_category_banner: false,
};
const ids = (p: { blocks: { id?: unknown }[] }) => p.blocks.map((b) => b.id);

describe('franjaDe', () => {
  it('separa arriba y abajo, en el orden en que vinieron', () => {
    const f = franjaDe(RESPUESTA);
    expect([ids(f.arriba), ids(f.abajo)]).toEqual([[1, 3], [2]]);
    expect(ids(todosLosBloques(f))).toEqual([1, 3, 2]);
  });

  it('la foto que carga primero (order 1) es sólo la de arriba, también sin nada arriba', () => {
    expect(franjaDe(RESPUESTA).arriba.blocks[0].order).toBe(1);
    const soloAbajo = franjaDe({ page_blocks: [seccion(0, 'bottom', texto(2))] });
    expect(soloAbajo.abajo.blocks[0].order).toBeGreaterThan(1);
    expect(soloAbajo.abajo.sections[0].blocks[0].order).toBe(soloAbajo.abajo.blocks[0].order);
  });

  it('sin `slot` va abajo; con uno desconocido no se dibuja; el vencido, tampoco', () => {
    const f = franjaDe({ page_blocks: [seccion(0, undefined, texto(1)), seccion(1, 'grid', texto(2)), seccion(2, 'top', texto(3, { active_till: '2020-01-01T00:00:00Z' }))] });
    expect([ids(f.arriba), ids(f.abajo)]).toEqual([[], [1]]);
  });

  it('con cualquier otra forma, sin bloques', () => {
    for (const x of [null, undefined, 'x', {}, { page_blocks: 'x' }, { page_blocks: [null] }]) expect(todosLosBloques(franjaDe(x)).blocks).toEqual([]);
  });
});

describe('getBloquesDeCategoria', () => {
  beforeEach(() => {
    m.config.mockReset().mockResolvedValue({ category_page_blocks: true });
    m.pedir.mockReset().mockResolvedValue({ data: RESPUESTA });
    vi.spyOn(console, 'error').mockImplementation(() => {});
  });

  it('pide los de esa categoría, con los tags que purga Hermes', async () => {
    expect(ids((await getBloquesDeCategoria('jeans')).arriba)).toEqual([1, 3]);
    const [ruta, o] = m.pedir.mock.calls[0];
    expect(ruta).toBe('/api/v2/pages/category/{slug}/page_blocks');
    expect(o).toMatchObject({ path: { slug: 'jeans' }, fetchOptions: { next: { revalidate: 300, tags: ['category-jeans', 'category-page-blocks'] } } });
  });

  it('la marca sin diseños publicados no hace ningún pedido de más', async () => {
    m.config.mockResolvedValue({});
    expect(todosLosBloques(await getBloquesDeCategoria('remeras')).blocks).toEqual([]);
    expect(m.pedir).not.toHaveBeenCalled();
    expect([hayDisenos(null), hayDisenos({ category_page_blocks: 'true' })]).toEqual([false, false]);
  });

  it('si la API falla, la categoría se ve sin bloques', async () => {
    m.pedir.mockRejectedValue(new Error('caída'));
    expect(todosLosBloques(await getBloquesDeCategoria('camperas')).blocks).toEqual([]);
    m.config.mockRejectedValue(new Error('caída'));
    expect(todosLosBloques(await getBloquesDeCategoria('buzos')).blocks).toEqual([]);
  });
});

describe('getPreviewDeCategoria', () => {
  it('trae el borrador con su categoría, sin caché', async () => {
    m.pedir.mockReset().mockResolvedValue({ data: { ...RESPUESTA, category_slug: 'jeans' } });
    const r = await getPreviewDeCategoria('tok');
    expect([r?.slug, r && ids(r.franja.abajo)]).toEqual(['jeans', [2]]);
    expect(m.pedir.mock.calls[0][1]).toMatchObject({ path: { token: 'tok' }, fetchOptions: { cache: 'no-store' } });
  });
  it('una falla se lanza: la página dice que no se pudo cargar', async () => {
    m.pedir.mockReset().mockRejectedValue(new Error('caída'));
    await expect(getPreviewDeCategoria('tok')).rejects.toThrow('caída');
  });
});
