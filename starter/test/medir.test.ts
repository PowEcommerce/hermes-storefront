import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { gtmPurchaseFrom, gtmSearchFrom, gtmViewItemListFrom, type GtmEvent } from '@hermesecommerce/storefront/gtm';

/**
 * Los componentes que miden, dibujados sin navegador: los hooks guardan su valor
 * entre un dibujo y otro, y los efectos corren de verdad después de cada uno.
 */
const hooks = vi.hoisted(() => {
  const h = { celdas: [] as unknown[], n: 0, efectos: [] as Array<() => void>, tarea: Promise.resolve() as Promise<unknown> };
  const celda = <T,>(inicial: () => T) => {
    const i = h.n++;
    if (!(i in h.celdas)) h.celdas[i] = inicial();
    return i;
  };
  const propios = {
    useRef: (v: unknown) => h.celdas[celda(() => ({ current: v }))],
    useState: (v: unknown) => {
      const i = celda(() => (typeof v === 'function' ? (v as () => unknown)() : v));
      return [h.celdas[i], (x: unknown) => void (h.celdas[i] = x)];
    },
    useEffect: (f: () => void) => void h.efectos.push(f),
    useId: () => 'id',
    useTransition: () => [false, (f: () => unknown) => void (h.tarea = Promise.resolve(f()))],
  };
  return { h, propios };
});
vi.mock('react', async (real) => ({ ...(await real<typeof import('react')>()), ...hooks.propios }));
vi.mock('server-only', () => ({}));
vi.mock('next/cache', () => ({ revalidatePath: () => {} }));
vi.mock('../lib/cookies', () => ({ leerCarrito: async () => 'crt_x', guardarCarrito: async () => {} }));
vi.mock('../app/checkout/actions', () => ({ finalizarCompra: vi.fn() }));
vi.mock('../components/Reviews', () => ({ Reviews: () => null, getResenas: async () => null }));
const api = vi.hoisted(() => ({
  config: { get: vi.fn() },
  cart: { get: vi.fn(), addLine: vi.fn(), updateLine: vi.fn(), removeLine: vi.fn() },
  catalog: { categories: vi.fn(), product: vi.fn(), changeVariant: vi.fn(), updateVariant: vi.fn(), products: vi.fn(), filters: vi.fn(), related: vi.fn(), searchEnabled: vi.fn(), search: vi.fn() },
}));
vi.mock('../lib/hermes', () => ({ hermes: api }));

import { AddToCart } from '../components/AddToCart';
import { CartLine } from '../components/CartLine';
import { BloqueParaRegalar, ProductosParaRegalar } from '../components/para-regalar/ProductosParaRegalar';
import { DetalleParaRegalar } from '../components/para-regalar/DetalleParaRegalar';
import { Accion } from '../components/para-regalar/piezas';
import { FormDeCompra, MedirListado, MedirTermino, MedirVista } from '../components/Medir';
import { MedirCompra } from '../app/checkout/vuelta/MedirCompra';
import { cambiarCantidad } from '../app/carrito/actions';
import CarritoPage from '../app/carrito/page';
import BuscarPage from '../app/buscar/page';
import FichaPage from '../app/productos/[slug]/page';
import { Plp } from '../components/plp/Plp';

// eslint-disable-next-line @typescript-eslint/no-explicit-any -- props y eventos de cualquier forma
type Suelto = Record<string, any>;
type Nodo = { type?: unknown; props?: Suelto };
const elementos = (n: unknown): Nodo[] =>
  Array.isArray(n) ? n.flatMap(elementos) : n && typeof n === 'object' ? [n as Nodo, ...elementos((n as Nodo).props?.children)] : [];

/** Dibuja (o vuelve a dibujar) un componente y corre sus efectos `veces` veces (StrictMode: 2). */
function dibujar<P>(C: (p: P) => unknown, props: P, veces = 1): Nodo[] {
  hooks.h.n = 0;
  hooks.h.efectos = [];
  const arbol = elementos(C(props));
  for (let i = 0; i < veces; i++) hooks.h.efectos.forEach((f) => f());
  return arbol;
}
/** La persona se fue a otra página y volvió: el componente arranca de cero. */
const desmontar = () => void (hooks.h.celdas = []);

let w: { dataLayer?: unknown; dispatchEvent: () => void; [k: string]: unknown };
const capa = () => w.dataLayer as Suelto[];
const eventos = () => capa().flatMap((e) => (e.event ? [e.event] : []));
const TAG_ROTO = () => Object.assign([], { push: () => { throw new Error('tag roto'); } });

beforeEach(() => {
  desmontar();
  w = { dataLayer: [], dispatchEvent: () => {} };
  vi.stubGlobal('window', w);
  vi.stubGlobal('location', { pathname: '/x', search: '' });
  vi.stubEnv('HERMES_TENANT', 'mimarca');
});
afterEach(() => {
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
  vi.resetAllMocks();
});

const ga4 = (o = {}) => ({
  item_name: 'Remera', item_id: '11', price: 1000, item_brand: 'mimarca', item_category: 'Remeras', item_variant: 'Talle: M',
  item_list_name: 'Remera', item_list_id: '11', affiliation: 'Tienda Online', coupon: null, discount: 0, quantity: 3, ...o,
});
const producto = (id: number, precio = 1000) => ({
  id, slug: `p${id}`, title: `P${id}`, main_property: { name: 'ROJO' },
  variant: { id: id * 10, non_formatted_price: precio, non_formatted_special_price: 0, has_special_price: false },
});
const lista = (ids: number[]) =>
  gtmViewItemListFrom(ids.map((i) => producto(i)), { brand: 'm', list: { id: 'c', name: 'C' } })!;

describe('MedirCompra (la vuelta del checkout)', () => {
  const compra = (order_id: number) =>
    gtmPurchaseFrom({ status: 'completed', payment_status: 'paid', order_id, amount: 10, currency: 'ARS' });

  it('manda el purchase al mostrarse, una sola vez (StrictMode, volver a dibujar)', () => {
    dibujar(MedirCompra, { orderId: 1, purchase: compra(1) }, 2);
    dibujar(MedirCompra, { orderId: 1, purchase: compra(1) });
    expect(eventos()).toEqual(['purchase']);
    expect(capa()[1].ecommerce.transaction_id).toBe('1');
  });

  it('sin pago acreditado no manda nada; si la medición se rompe, la página sigue', () => {
    dibujar(MedirCompra, { orderId: 2, purchase: null });
    expect(capa()).toEqual([]);
    w.dataLayer = TAG_ROTO();
    expect(() => dibujar(MedirCompra, { orderId: 3, purchase: compra(3) })).not.toThrow();
  });
});

describe('MedirVista', () => {
  it('una vez por vista, aunque la página se vuelva a dibujar', () => {
    dibujar(MedirVista, { evento: lista([1, 2]) }, 2);
    dibujar(MedirVista, { evento: lista([1, 2]) });
    expect(eventos()).toEqual(['view_item_list']);
    dibujar(MedirVista, { evento: lista([3]) }); // otra página del listado
    vi.stubGlobal('location', { pathname: '/x', search: '?color=ROJO' });
    dibujar(MedirVista, { evento: lista([3]) }); // un filtro que deja los mismos
    expect(eventos()).toHaveLength(3);
  });

  it('el carrito, una vez aunque cambien las cantidades', () => {
    const ver = (n: number): GtmEvent => ({ event: 'view_cart', ecommerce: { value: n } });
    for (const n of [1, 2, 3]) dibujar(MedirVista, { evento: ver(n) });
    expect(eventos()).toEqual(['view_cart']);
  });
});

describe('MedirTermino (search)', () => {
  const buscar = (q: string, resto = '', veces = 1) => {
    vi.stubGlobal('location', { pathname: '/buscar', search: `?q=${q}${resto}` });
    w.location = location;
    dibujar(MedirTermino, { evento: gtmSearchFrom(q) }, veces);
  };

  it('una vez por búsqueda: StrictMode, otra página o volver de una ficha no la repiten', () => {
    buscar('jean', '', 2);
    buscar('jean', '&page=2');
    desmontar();
    buscar('jean');
    buscar('remera');
    expect(capa().filter((e) => e.event)).toEqual([
      { event: 'search', search_term: 'jean' },
      { event: 'search', search_term: 'remera' },
    ]);
  });

  it('sin contenedor, o con la medición rota, la página sigue', () => {
    dibujar(MedirTermino, { evento: null });
    expect(capa()).toEqual([]);
    w.dataLayer = TAG_ROTO();
    expect(() => buscar('campera')).not.toThrow();
  });
});

describe('MedirListado (select_item)', () => {
  /** Un toque en la tarjeta de la variante `id`. */
  const tocar = (nodos: Nodo[], id: string | null, enBoton = false, despues = true) => {
    const tarjeta = { getAttribute: () => id };
    const link = { closest: () => (id ? tarjeta : null) };
    const target = { closest: (s: string) => (s === 'button' ? (enBoton ? {} : null) : link) };
    nodos.find((n) => n.props?.onClick)!.props!.onClick({ target });
    if (despues) vi.runAllTimers();
  };
  beforeEach(() => void vi.useFakeTimers());
  afterEach(() => void vi.useRealTimers());

  it('el producto tocado, con la posición que tenía en el listado', () => {
    const nodos = dibujar(MedirListado, { evento: lista([1, 2]), children: 'grilla' });
    tocar(nodos, '20');
    expect(eventos()).toEqual(['select_item']);
    expect(capa()[1].ecommerce).toMatchObject({ item_list_id: 'c', items: [{ item_id: '20', index: 1 }] });
  });

  it('sale después del toque, no durante: los tags no demoran el cambio de página', () => {
    tocar(dibujar(MedirListado, { evento: lista([1]), children: null }), '10', false, false);
    expect(capa()).toEqual([]);
    vi.runAllTimers();
    expect(eventos()).toEqual(['select_item']);
  });

  it('un botón de la tarjeta, otro link o uno que no está en el listado: nada', () => {
    const nodos = dibujar(MedirListado, { evento: lista([1]), children: null });
    tocar(nodos, '10', true);
    tocar(nodos, null);
    tocar(nodos, '999');
    expect(capa()).toEqual([]);
  });

  it('sin contenedor deja la grilla como está', () => {
    expect(MedirListado({ evento: null, children: 'grilla' })).toBe('grilla');
  });
});

describe('FormDeCompra (begin_checkout)', () => {
  const evento: GtmEvent<'begin_checkout'> = { event: 'begin_checkout', ecommerce: {} };
  const enviar = (nodos: Nodo[]) => nodos.find((n) => n.type === 'form')!.props!.onSubmit();

  it('al tocar, no al mostrarse; dos toques cuentan uno', () => {
    const nodos = dibujar(FormDeCompra, { evento, children: null });
    expect(capa()).toEqual([]);
    enviar(nodos);
    enviar(dibujar(FormDeCompra, { evento, children: null }));
    expect(eventos()).toEqual(['begin_checkout']);
  });

  it('si la medición se rompe, o no hay contenedor, el form se envía igual', () => {
    w.dataLayer = TAG_ROTO();
    expect(() => enviar(dibujar(FormDeCompra, { evento, children: null }))).not.toThrow();
    delete w.dataLayer;
    expect(() => enviar(dibujar(FormDeCompra, { evento, children: null }))).not.toThrow();
    expect(w).not.toHaveProperty('dataLayer');
  });
});

describe('agregar y sacar del carrito', () => {
  const props = { titulo: 'Remera', talles: [{ variantId: 11, label: null, stock: 5, precio: null }], sinStock: false, precioSinTalle: null };
  const agregar = async () => {
    dibujar(AddToCart, props).find((n) => n.type === 'button' && n.props!.children === 'Agregar al carrito')!.props!.onClick();
    await hooks.h.tarea;
    return dibujar(AddToCart, props).find((n) => n.props?.role === 'status')?.props?.children[0];
  };

  it('add_to_cart con lo que entró de verdad', async () => {
    api.cart.addLine.mockResolvedValue({ data: { quantity_added: 1, ga4_item: ga4({ quantity: 1 }), event_id_add_to_cart: 'ev' }, cartToken: null });
    expect(await agregar()).toContain('Agregado al carrito');
    expect(eventos()).toEqual(['add_to_cart']);
    expect(capa()[1].ecommerce).toMatchObject({ value: 1000, event_id_add_to_cart: 'ev', items: [{ item_id: '11', quantity: 1 }] });
  });

  it('se agrega igual con la medición rota, sin contenedor o sin ga4_item; si no se agregó, no se mide', async () => {
    api.cart.addLine.mockResolvedValue({ data: { quantity_added: 1, ga4_item: ga4() }, cartToken: null });
    w.dataLayer = TAG_ROTO();
    expect(await agregar()).toContain('Agregado al carrito');
    delete w.dataLayer;
    expect(await agregar()).toContain('Agregado al carrito');
    w.dataLayer = [];
    api.cart.addLine.mockResolvedValue({ data: { quantity_added: 1, ga4_item: null }, cartToken: null });
    expect(await agregar()).toContain('Agregado al carrito');
    vi.spyOn(console, 'error').mockImplementation(() => {});
    api.cart.addLine.mockRejectedValue(new Error('sin stock'));
    expect(await agregar()).not.toContain('Agregado');
    expect(capa()).toEqual([]);
  });

  const linea = { id: 5, item_id: 1, quantity: 3, stock: 9, title: 'R', image: null, properties: [], ga4_item: ga4() };
  const cambiar = async (boton: RegExp) => {
    const nodos = dibujar(CartLine as (p: unknown) => unknown, { line: linea });
    nodos.find((n) => n.type === 'button' && boton.test(n.props!['aria-label'] ?? String(n.props!.children)))!.props!.onClick();
    await hooks.h.tarea;
  };

  it('remove_from_cart con las unidades que se sacaron; sumar no es un evento', async () => {
    api.cart.removeLine.mockResolvedValue({});
    await cambiar(/Quitar/);
    api.cart.updateLine.mockResolvedValue({ items: [{ id: 5, quantity: 1 }] }); // quedaba menos stock que lo pedido
    await cambiar(/Restar/);
    expect(capa().filter((e) => e.event).map((e) => [e.event, e.ecommerce.items[0].quantity, e.ecommerce.value])).toEqual([
      ['remove_from_cart', 3, 3000],
      ['remove_from_cart', 2, 2000],
    ]);
    api.cart.updateLine.mockResolvedValue({ items: [{ id: 5, quantity: 4 }] });
    await cambiar(/Sumar/);
    vi.spyOn(console, 'error').mockImplementation(() => {});
    api.cart.removeLine.mockRejectedValue(new Error('API caída'));
    await cambiar(/Quitar/);
    expect(eventos()).toHaveLength(2);
  });

  it('si la respuesta viene sin items, el cambio se hizo igual: vale lo pedido', async () => {
    for (const respuesta of [{}, null]) {
      api.cart.updateLine.mockResolvedValue(respuesta);
      expect(await cambiarCantidad(5, 2)).toEqual({ ok: true, message: '', cantidad: 2 });
    }
  });
});

describe('el bloque «Productos para regalar»', () => {
  const caja = {
    variant_id: 11, item_id: 1, title: 'Caja', tagline: '', images: [], description: '', price_cents: 100000, price_without_tax_cents: null,
    stock: 5, quantity: 'one', show_in_cart: true, min_cents: null, promo_price_cents: null,
  };
  const bolsa = { ...caja, variant_id: 12, item_id: 2, title: 'Bolsa' };
  const compra = { id: 1, variant_id: 99, item_id: 9, quantity: 1, ga4_item: ga4() };
  const suya = { id: 7, variant_id: 11, item_id: 1, quantity: 1, ga4_item: ga4({ quantity: 1 }) };
  const bloque = (lineas: unknown[], products: unknown[] = [caja, bolsa]) =>
    dibujar(BloqueParaRegalar as (p: unknown) => unknown, { datos: { title: 'Para regalar', products }, lineas, baseCents: 0 });
  /** Toca el botón de verdad del primer producto. */
  const tocar = async (nodos: Nodo[]) => {
    const { props } = nodos.find((n) => n.type === Accion)!;
    const celdas = hooks.h.celdas;
    desmontar();
    const boton = dibujar(Accion as (p: unknown) => unknown, props).find((n) => n.type === 'button')!;
    hooks.h.celdas = celdas;
    boton.props!.onClick();
    await hooks.h.tarea;
  };
  const alertas = (nodos: Nodo[]) => nodos.filter((n) => n.props?.role === 'alert').map((n) => n.props!.children);
  const verDetalle = (nodos: Nodo[]) => nodos.find((n) => n.props?.['aria-haspopup'] === 'dialog')!.props!.onClick();

  it('agregar y quitar: un pedido y un evento cada uno, aunque se vuelva a dibujar', async () => {
    api.cart.addLine.mockResolvedValue({ data: { quantity_added: 1, ga4_item: ga4({ quantity: 1 }), event_id_add_to_cart: 'ev' }, cartToken: null });
    await tocar(bloque([compra]));
    bloque([compra, suya]);
    expect(api.cart.addLine.mock.calls).toEqual([['crt_x', { variant_id: 11, quantity: 1, gift_product: true }]]);
    expect(eventos()).toEqual(['add_to_cart']);

    api.cart.removeLine.mockResolvedValue({});
    // El ítem gratis de una promoción, de la misma variante, no se toca.
    await tocar(bloque([compra, { ...suya, id: -3, promotion_gift: true }, suya]));
    bloque([compra]);
    expect(api.cart.removeLine.mock.calls).toEqual([['crt_x', 7]]);
    expect(eventos()).toEqual(['add_to_cart', 'remove_from_cart']);
    expect(capa().filter((e) => e.event).map((e) => e.ecommerce.items[0].quantity)).toEqual([1, 1]);
  });

  it('si no se pudo, lo dice y no mide', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {});
    api.cart.addLine.mockRejectedValue(new Error('API caída'));
    await tocar(bloque([compra]));
    expect(alertas(bloque([compra]))).toEqual(['No pudimos agregarlo al carrito.', '']);
    expect(capa()).toEqual([]);
  });

  it('si al quitarlo deja de ofrecerse: se cierra su detalle, los errores se ven y el foco va al título', async () => {
    api.cart.removeLine.mockResolvedValue({});
    const agotada = { ...caja, stock: 0 };
    const antes = bloque([compra, suya], [agotada, bolsa]);
    const foco = vi.fn();
    antes.find((n) => n.type === 'h2')!.props!.ref.current = { focus: foco };
    verDetalle(antes);
    const conDetalle = bloque([compra, suya], [agotada, bolsa]);
    expect(conDetalle.some((n) => n.type === DetalleParaRegalar)).toBe(true);
    expect(alertas(conDetalle)).toEqual([false, false]); // se leen en la ventana
    await tocar(conDetalle);
    expect(foco).not.toHaveBeenCalled();
    const despues = bloque([compra], [agotada, bolsa]);
    expect(foco).toHaveBeenCalledTimes(1);
    expect(despues.some((n) => n.type === DetalleParaRegalar)).toBe(false);
    expect(alertas(despues)).toEqual(['']);
    // Si vuelve a estar en el carrito, la ventana no se abre sola.
    expect(bloque([compra, suya], [agotada, bolsa]).some((n) => n.type === DetalleParaRegalar)).toBe(false);
  });

  it('la página lo monta, y así lo pide, sólo si el carrito trae la clave de la app', async () => {
    api.config.get.mockResolvedValue({ checkout: { config: { gtm: null } } });
    const carrito = { currency: 'ARS', has_entries: true, total_cents: 1, subtotal_cents: 1, discount_cents: 0, items: [{ ...compra, stock: 9, properties: [] }] };
    const montado = async (extra: object) => {
      api.cart.get.mockResolvedValue({ ...carrito, ...extra });
      const arbol = await (CarritoPage as (p: object) => Promise<unknown>)({ params: Promise.resolve({}), searchParams: Promise.resolve({}) });
      return elementos(arbol).find((n) => n.type === ProductosParaRegalar)?.props;
    };
    expect(await montado({})).toBeUndefined();
    expect(await montado({ gift_products_base_cents: null })).toBeUndefined();
    expect(await montado({ gift_products_base_cents: 0 })).toMatchObject({ baseCents: 0 });
  });
});

describe('qué mide cada página', () => {
  const conGtm = (si: boolean) => api.config.get.mockResolvedValue({ checkout: { config: { gtm: si ? 'GTM-ABC1234' : null } } });
  const medidos = (arbol: unknown) => elementos(arbol).filter((n) => n.props && 'evento' in n.props).map((n) => n.props!.evento);
  const pagina = (P: unknown, params: object, searchParams: object = {}) =>
    (P as (p: object) => Promise<unknown>)({ params: Promise.resolve(params), searchParams: Promise.resolve(searchParams) });

  const CategoriaPage = async ({ params, searchParams }: { params: Promise<{ slug: string }>; searchParams: Promise<{ page?: string }> }) =>
    Plp({ slug: (await params).slug, pagina: Number((await searchParams).page ?? 1), searchParams: {} });

  const COLORES = [{ id: 7, description: 'ROJO', stock: 1 }, { id: 8, description: 'AZUL', stock: 1 }];
  beforeEach(() => {
    api.catalog.product.mockResolvedValue({
      ...producto(1), categories: [{ id: 1, name: 'Remeras', slug: 'remeras-todo' }], pictures: [], choices: [],
      main_property: { type: 'Color', name: 'Color', option_id: 7, available_options: COLORES },
    });
    api.catalog.changeVariant.mockResolvedValue({ variant_id: 99, non_formatted_price: 800, non_formatted_special_price: 600, has_special_price: true });
    api.catalog.updateVariant.mockResolvedValue(null);
    // La categoría es la última de la miga que no sea «Ver todo».
    api.catalog.categories.mockResolvedValue({
      categories: [{ name: 'Ropa', slug: 'ropa', children: [{ name: 'Remeras', slug: 'remeras', children: [{ name: 'Ver todo', slug: 'remeras-todo' }] }] }],
    });
    api.catalog.related.mockResolvedValue(null);
    api.catalog.filters.mockResolvedValue(null);
    api.catalog.searchEnabled.mockResolvedValue(false);
    api.catalog.products.mockResolvedValue({ items: [producto(1), producto(2)], total: 50, items_per_page: 24, category: { name: 'Remeras' } });
    api.cart.get.mockResolvedValue({ currency: 'ARS', has_entries: true, total_cents: 270000, subtotal_cents: 300000, discount_cents: 30000, items: [{ ...{ id: 5, item_id: 1, quantity: 3, stock: 9, properties: [] }, ga4_item: ga4() }] });
  });

  it('la ficha: el color que se muestra', async () => {
    conGtm(true);
    const [porDefecto] = medidos(await pagina(FichaPage, { slug: 'p1' }));
    expect(porDefecto).toMatchObject({ event: 'view_item', ecommerce: { value: 1000, items: [{ item_id: '10', item_brand: 'mimarca', item_category: 'Remeras', item_variant: 'Color: ROJO' }] } });
    const [azul] = medidos(await pagina(FichaPage, { slug: 'p1' }, { color: '8' }));
    expect(azul).toMatchObject({ ecommerce: { value: 600, items: [{ item_id: '99', discount: 200, item_variant: 'Color: AZUL' }] } });
  });

  it('la ficha: abrir la solapa de la guía de talles, con el producto que se muestra; las otras, no', async () => {
    vi.useFakeTimers();
    const oyentes = new Set<(e: unknown) => void>();
    vi.stubGlobal('document', {
      addEventListener: (_: string, f: (e: unknown) => void) => void oyentes.add(f),
      removeEventListener: (_: string, f: (e: unknown) => void) => void oyentes.delete(f),
    });
    const solapas = ['Detalles', 'GUÍA de Talles'].map((title, position) => ({ position, title, html: '<p>x</p>' }));
    api.catalog.product.mockResolvedValue({ ...producto(1), categories: [], pictures: [], choices: [], solapas });
    for (const gtm of [true, false]) {
      conGtm(gtm);
      w.dataLayer = [];
      desmontar();
      oyentes.clear();
      const nodos = elementos(await pagina(FichaPage, { slug: 'p1' }));
      dibujar(MedirVista, nodos.find((n) => n.type === MedirVista)!.props as { evento: GtmEvent | null });
      const titulos = nodos.filter((n) => n.type === 'details').map((d) => elementos(d).find((n) => n.type === 'summary')!.props!.children);
      expect(titulos).toEqual(['Detalles', 'GUÍA de Talles']);
      for (const textContent of titulos) {
        const summary = {
          textContent, getAttribute: () => null, parentElement: { hasAttribute: () => false },
          closest: (s: string): unknown => (s === 'summary' ? summary : null),
        };
        oyentes.forEach((f) => f({ target: summary }));
      }
      vi.runAllTimers();
      expect(capa().filter((e) => e.event === 'click_tabla_talle')).toEqual(
        gtm ? [{ event: 'click_tabla_talle', item_id: '10', item_name: 'P1', item_category: '' }] : [],
      );
    }
    vi.useRealTimers();
  });

  it('el listado: la posición sigue en la página 2; y cada tarjeta dice qué variante es', async () => {
    conGtm(true);
    const arbol = await pagina(CategoriaPage, { slug: 'remeras' }, { page: '2' });
    expect(medidos(arbol)).toMatchObject([
      { event: 'view_item_list', ecommerce: { item_list_id: 'remeras', item_list_name: 'Remeras', items: [{ item_id: '10', index: 24 }, { index: 25 }] } },
    ]);
    const grilla = elementos(arbol).find((n) => n.props?.products)!;
    const tarjetas = elementos((grilla.type as (p: unknown) => unknown)(grilla.props)).map((n) => n.props?.['data-variante']);
    expect(tarjetas.filter(Boolean)).toEqual([10, 20]);
  });

  it('la búsqueda: el término y después el listado, siempre con la misma lista', async () => {
    conGtm(true);
    expect(medidos(await pagina(BuscarPage, {}, { q: ' remera  lisa ' }))).toMatchObject([
      { event: 'search', search_term: 'remera lisa' },
      { event: 'view_item_list', ecommerce: { item_list_id: 'search_results', item_list_name: 'SEARCH RESULTS', items: [{ index: 0 }, { index: 1 }] } },
    ]);
  });

  it('buscar sin resultados o con la API caída también es una búsqueda; sin término, no', async () => {
    conGtm(true);
    api.catalog.products.mockResolvedValue({ items: [], total: 0, items_per_page: 24 });
    expect(medidos(await pagina(BuscarPage, {}, { q: 'zzz' }))).toEqual([{ event: 'search', search_term: 'zzz' }, null]);
    api.catalog.products.mockRejectedValue(new Error('API caída'));
    expect(medidos(await pagina(BuscarPage, {}, { q: 'zzz' }))).toEqual([{ event: 'search', search_term: 'zzz' }]);
    expect(medidos(await pagina(BuscarPage, {}))).toEqual([null]);
  });

  it('el carrito: view_cart y begin_checkout con el mismo valor, el total sin envío', async () => {
    conGtm(true);
    expect(medidos(await pagina(CarritoPage, {}))).toMatchObject([
      { event: 'view_cart', ecommerce: { value: 2700 } },
      { event: 'begin_checkout', ecommerce: { value: 2700, coupon: null } },
    ]);
  });

  it('sin contenedor no se arma ningún evento, ni se pide nada de más', async () => {
    const paginas: Array<[unknown, object, object]> = [
      [FichaPage, { slug: 'p1' }, {}],
      [CategoriaPage, { slug: 'remeras' }, {}],
      [BuscarPage, {}, { q: 'remera' }],
      [CarritoPage, {}, {}],
    ];
    const pedidos = () => [...Object.values(api.catalog), ...Object.values(api.cart)].reduce((n, f) => n + f.mock.calls.length, 0);
    for (const [P, params, sp] of paginas) {
      conGtm(false);
      const antes = pedidos();
      expect(medidos(await pagina(P, params, sp)).filter(Boolean)).toEqual([]);
      const sin = pedidos() - antes;
      conGtm(true);
      await pagina(P, params, sp);
      expect(pedidos() - antes).toBe(sin * 2);
    }
  });
});
