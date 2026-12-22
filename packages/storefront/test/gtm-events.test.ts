import { afterEach, describe, expect, it, vi } from 'vitest';
import type { Schema } from '../src/index';
import {
  GTM_SEARCH_LIST,
  gtmAddToCartFrom,
  gtmBeginCheckoutFrom,
  gtmBrandFrom,
  gtmPurchaseFrom,
  gtmRemoveFromCartFrom,
  gtmSearchFrom,
  gtmSelectItemFrom,
  gtmViewCartFrom,
  gtmViewItemFrom,
  gtmViewItemListFrom,
  trackGtm,
  type GtmCartItem,
} from '../src/gtm';

// Tipados con los schemas de la API: si cambian, esto deja de compilar.
const DEL_LISTADO = {
  id: 10,
  title: 'Blazer Bresse',
  slug: 'blazer-bresse',
  variant: { id: 501, non_formatted_price: 385000, non_formatted_special_price: 288750, has_special_price: true },
  main_property: { name: 'AZUL', option_id: 7 },
} as Schema<'ProductoV2'>;

const DEL_BUSCADOR = {
  pg_id: 11,
  variant_id: 601,
  title: 'Jean Recto',
  slug: 'jean-recto',
  variant: { _id: 601, non_formatted_price: 90000, non_formatted_special_price: 0, main_property: { name: 'NEGRO' } },
} as Schema<'CatalogoRecord'>;

const FICHA = {
  id: 10,
  title: 'Blazer Bresse',
  variant: { id: 501, non_formatted_price: 385000, non_formatted_special_price: 288750, has_special_price: true },
  main_property: {
    name: 'Color',
    option_id: 7,
    available_options: [
      { id: 7, description: 'AZUL' },
      { id: 8, description: 'ROJO' },
    ],
  },
} as unknown as Schema<'ProductoFicha'>;

const ga4 = (o: Partial<GtmCartItem> = {}): GtmCartItem => ({
  item_name: 'Remera Lisa',
  item_id: '11',
  price: 45000.1,
  item_brand: 'mimarca',
  item_category: 'Remeras',
  item_variant: 'Talle: M / Color: Negro',
  item_list_name: 'Remera Lisa',
  item_list_id: '11',
  affiliation: 'Tienda Online',
  coupon: null,
  discount: 0,
  quantity: 2,
  ...o,
});
const SIN_LISTA = (({ item_list_name: _n, item_list_id: _i, ...x }) => x)(ga4());

const LISTA = { id: 'blazers', name: 'Blazers' };
const enLista = gtmViewItemListFrom([DEL_LISTADO, DEL_BUSCADOR], { brand: 'mimarca', list: LISTA, startIndex: 24 })!;

describe('gtmBrandFrom', () => {
  it('el tenant, sin el sufijo de outlet', () => {
    expect(gtmBrandFrom(' mimarca ')).toBe('mimarca');
    expect(gtmBrandFrom('mimarca-outlet')).toBe('mimarca');
    expect(gtmBrandFrom(undefined)).toBe('');
  });
});

describe('view_item_list y select_item', () => {
  it('cada producto con su precio final, el descuento aparte y su posición en la lista completa', () => {
    expect(enLista).toEqual({
      event: 'view_item_list',
      ecommerce: {
        item_list_id: 'blazers',
        item_list_name: 'Blazers',
        currency: 'ARS',
        items: [
          {
            item_name: 'Blazer Bresse',
            item_id: '501',
            price: 288750,
            item_brand: 'mimarca',
            item_category: 'Blazers',
            item_variant: 'AZUL',
            item_list_name: 'Blazers',
            item_list_id: 'blazers',
            affiliation: 'Tienda Online',
            coupon: null,
            discount: 96250,
            quantity: 1,
            index: 24,
          },
          expect.objectContaining({ item_id: '601', price: 90000, discount: 0, item_variant: 'NEGRO', index: 25 }),
        ],
      },
    });
  });

  it('sin productos, null; uno que no se entiende no tira ni frena a los demás', () => {
    const o = { brand: 'mimarca', list: GTM_SEARCH_LIST };
    expect(gtmViewItemListFrom([], o)).toBeNull();
    expect(gtmViewItemListFrom([{ title: 'x', variant: null }, DEL_LISTADO], o)?.ecommerce.items).toMatchObject([
      { item_id: '501', index: 1, item_list_id: 'search_results', item_list_name: 'SEARCH RESULTS' },
    ]);
    expect(gtmViewItemListFrom(null as never, o)).toBeNull();
  });

  it('select_item: el mismo producto, con la lista y la posición con que se mostró', () => {
    expect(gtmSelectItemFrom(enLista, 501)).toEqual({
      event: 'select_item',
      ecommerce: {
        currency: 'ARS',
        value: 288750,
        item_list_id: 'blazers',
        item_list_name: 'Blazers',
        items: [enLista.ecommerce.items![0]],
      },
    });
    expect(gtmSelectItemFrom(enLista, '999')).toBeNull();
  });
});

describe('view_item', () => {
  it('sin lista ni posición, con «Propiedad: valor» y la categoría de la miga', () => {
    const e = gtmViewItemFrom(FICHA, { brand: 'mimarca', category: 'Blazers' })!;
    expect(e).toEqual({
      event: 'view_item',
      ecommerce: {
        currency: 'ARS',
        value: 288750,
        items: [
          {
            item_name: 'Blazer Bresse',
            item_id: '501',
            price: 288750,
            item_brand: 'mimarca',
            item_category: 'Blazers',
            item_variant: 'Color: AZUL',
            affiliation: 'Tienda Online',
            coupon: null,
            discount: 96250,
            quantity: 1,
          },
        ],
      },
    });
  });

  it('otro color: la variante, el precio y el nombre de ese color', () => {
    const variant = { variant_id: 502, non_formatted_price: 385000, non_formatted_special_price: 0, has_special_price: false };
    expect(gtmViewItemFrom(FICHA, { brand: 'm', variant, optionId: 8 })?.ecommerce).toMatchObject({
      value: 385000,
      items: [{ item_id: '502', price: 385000, discount: 0, item_variant: 'Color: ROJO', item_category: '' }],
    });
  });

  it('un especial vencido no es el precio ni un descuento; `ga4_category` manda sobre la miga', () => {
    const p = { ...FICHA, ga4_category: 'Sastrería', variant: { ...FICHA.variant, has_special_price: false } };
    expect(gtmViewItemFrom(p, { brand: 'm', category: 'Blazers' })?.ecommerce.items).toMatchObject([
      { price: 385000, discount: 0, item_category: 'Sastrería' },
    ]);
  });
});

describe('add_to_cart y remove_from_cart', () => {
  it('lo que entró al carrito, con el id para deduplicar y sin la lista inventada', () => {
    expect(gtmAddToCartFrom({ ga4_item: ga4({ quantity: 3 }), event_id_add_to_cart: 'ev-1' })).toEqual({
      event: 'add_to_cart',
      ecommerce: {
        currency: 'ARS',
        value: 135000.3,
        items: [{ ...SIN_LISTA, quantity: 3 }],
        event_id_add_to_cart: 'ev-1',
      },
    });
    expect(gtmAddToCartFrom({ ga4_item: ga4() }, { list: LISTA })?.ecommerce.items).toMatchObject([
      { item_list_name: 'Blazers', item_list_id: 'blazers' },
    ]);
    expect(gtmAddToCartFrom({ ga4_item: null })).toBeNull();
  });

  it('las unidades que se sacaron; sin unidades (o al subir la cantidad), null', () => {
    expect(gtmRemoveFromCartFrom({ ga4_item: ga4({ quantity: 5 }) }, 2)).toEqual({
      event: 'remove_from_cart',
      ecommerce: { currency: 'ARS', value: 90000.2, items: [{ ...SIN_LISTA, quantity: 2 }] },
    });
    for (const n of [0, -1, NaN]) expect(gtmRemoveFromCartFrom({ ga4_item: ga4() }, n)).toBeNull();
    expect(gtmRemoveFromCartFrom({ ga4_item: null }, 1)).toBeNull();
  });
});

describe('view_cart y begin_checkout', () => {
  const carrito = (total_cents: number | null, items = [ga4(), ga4({ item_id: '12', price: 199999.8, quantity: 1 })]) => ({
    currency: 'ARS',
    has_entries: true,
    total_cents,
    items: items.map((ga4_item) => ({ ga4_item })),
  });

  it('el descuento repartido entre los productos: el valor es el total del carrito, sin envío', () => {
    const e = gtmViewCartFrom(carrito(27_000_000))!;
    expect(e.ecommerce.value).toBe(270000);
    expect(e.ecommerce.items).toMatchObject([
      { price: 41896.65, discount: 3103.45, quantity: 2, index: 0, item_list_name: 'Remera Lisa' },
      { price: 186206.7, discount: 13793.1, quantity: 1, index: 1 },
    ]);
  });

  it('sin descuento, o si falta el ga4_item de una línea, los productos van como están', () => {
    expect(gtmViewCartFrom(carrito(29_000_000))?.ecommerce).toMatchObject({ value: 290000, items: [{ price: 45000.1 }, {}] });
    const c = carrito(100);
    expect(gtmViewCartFrom({ ...c, items: [...c.items, { ga4_item: null }] })?.ecommerce.value).toBe(290000);
    expect(gtmViewCartFrom(carrito(null))?.ecommerce.value).toBe(290000);
  });

  it('begin_checkout: lo mismo, con coupon', () => {
    const { currency, value, items } = gtmViewCartFrom(carrito(27_000_000))!.ecommerce;
    expect(gtmBeginCheckoutFrom(carrito(27_000_000))).toEqual({
      event: 'begin_checkout',
      ecommerce: { currency, value, coupon: null, items },
    });
  });

  it('vacío o ilegible: null', () => {
    for (const c of [null, undefined, carrito(0, []), { ...carrito(1), has_entries: false }, {} as never]) {
      expect(gtmViewCartFrom(c)).toBeNull();
      expect(gtmBeginCheckoutFrom(c)).toBeNull();
    }
  });
});

describe('purchase con los productos de la sesión', () => {
  const items = [
    { ...SIN_LISTA, item_name: 'Remera Lisa', price: 9000, discount: 1000, quantity: 2 } as never,
  ];
  const SESION: Schema<'CheckoutSession'> = {
    id: 'cs_x',
    status: 'completed',
    payment_status: 'paid',
    order_id: 987,
    amount: 19500,
    currency: 'ARS',
    expires_at: '',
    created_at: '',
    completed_at: null,
    shipping: 1500,
    tax: 3384.3,
    items,
    event_id_purchase: 'ev-9',
  };

  it('el valor es el de los productos; el envío y el IVA van aparte', () => {
    expect(gtmPurchaseFrom(SESION)).toEqual({
      event: 'purchase',
      ecommerce: {
        transaction_id: '987',
        affiliation: 'Tienda Online',
        value: 18000,
        tax: 3384.3,
        shipping: 1500,
        currency: 'ARS',
        coupon: null,
        items,
        event_id_purchase: 'ev-9',
      },
    });
  });

  it('si la API no los manda (o vienen vacíos), el total del pedido y sin productos', () => {
    for (const cambio of [{ items: null }, { items: undefined }, { items: [] }])
      expect(gtmPurchaseFrom({ ...SESION, ...cambio })?.ecommerce).toEqual({ transaction_id: '987', value: 19500, currency: 'ARS' });
    expect(gtmPurchaseFrom(null as never)).toBeNull();
  });
});

describe('search', () => {
  afterEach(() => void vi.unstubAllGlobals());
  /** Una página recién cargada, y una visita a cada dirección. */
  const cargar = async (dataLayer: unknown = []) => {
    vi.resetModules();
    const { trackGtmSearch } = await import('../src/gtm');
    const w = { dataLayer, location: { pathname: '/buscar', search: '' } };
    vi.stubGlobal('window', w);
    return {
      w,
      ver: (search: string, termino = new URLSearchParams(search).get('q')) => {
        w.location.search = search;
        return trackGtmSearch(gtmSearchFrom(termino));
      },
    };
  };

  it('el término tal cual, con los espacios emparejados; vacío = null', () => {
    expect(gtmSearchFrom('  Jean   Recto ')).toEqual({ event: 'search', search_term: 'Jean Recto' });
    for (const t of ['', '   ', null, undefined, 7 as never]) expect(gtmSearchFrom(t)).toBeNull();
  });

  it('una vez por búsqueda: ni al volver a dibujar ni al pasar de página', async () => {
    const { w, ver } = await cargar();
    expect(ver('?q=jean')).toBe(true);
    for (const otra of ['?q=jean', '?q=jean&page=2', '?q=jean&page_number=3', '?pagina=2&q=jean']) expect(ver(otra)).toBe(false);
    expect(w.dataLayer).toEqual([{ ecommerce: null }, { event: 'search', search_term: 'jean' }]);
  });

  it('otro término, otro filtro u otro orden es otra búsqueda; recargar, también', async () => {
    const { ver } = await cargar();
    for (const s of ['?q=jean', '?q=remera', '?q=remera&color=ROJO', '?q=remera&sort=price_asc', '?q=jean']) expect(ver(s), s).toBe(true);
    expect((await cargar()).ver('?q=jean')).toBe(true);
  });

  it('sin contenedor o con la medición rota: false, sin tirar, y sale cuando se puede', async () => {
    const roto = Object.assign([], { push: () => { throw new Error('tag roto'); } });
    for (const malo of [undefined, null, {}, roto]) {
      const { w, ver } = await cargar(malo);
      if (malo === undefined) delete (w as { dataLayer?: unknown }).dataLayer;
      expect(ver('?q=jean')).toBe(false);
      w.dataLayer = [];
      expect(ver('?q=jean')).toBe(true);
    }
    vi.unstubAllGlobals();
    const { trackGtmSearch } = await import('../src/gtm');
    expect(trackGtmSearch(gtmSearchFrom('jean'))).toBe(false); // en el servidor
  });
});

describe('trackGtm', () => {
  afterEach(() => void vi.unstubAllGlobals());
  const evento = gtmViewItemFrom(FICHA, { brand: 'm' })!;

  it('limpia el ecommerce anterior y empuja el evento', () => {
    const dataLayer: unknown[] = [];
    vi.stubGlobal('window', { dataLayer });
    expect(trackGtm(evento)).toBe(true);
    expect(dataLayer).toEqual([{ ecommerce: null }, evento]);
  });

  it('sin contenedor (sin dataLayer), sin evento o en el servidor: no hace nada', () => {
    expect(trackGtm(evento)).toBe(false);
    const w = {} as { dataLayer?: unknown };
    vi.stubGlobal('window', w);
    expect(trackGtm(evento)).toBe(false);
    expect(w).toEqual({});
    w.dataLayer = [];
    expect(trackGtm(null)).toBe(false);
    expect(w.dataLayer).toEqual([]);
  });

  it('un push que tira o un dataLayer que no es una lista: false, sin tirar', () => {
    const roto = Object.assign([], { push: () => { throw new Error('tag roto'); } });
    for (const dataLayer of [roto, {}, 'x', 7]) {
      vi.stubGlobal('window', { dataLayer });
      expect(trackGtm(evento)).toBe(false);
    }
  });
});
