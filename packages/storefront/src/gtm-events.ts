/**
 * Los eventos de ecommerce de GA4 que manda la tienda: `view_item_list`,
 * `select_item`, `view_item`, `add_to_cart`, `remove_from_cart`, `view_cart` y
 * `begin_checkout`; `search`, la búsqueda, y `click_tabla_talle`, la guía de
 * talles. Los del envío y el pago los manda el checkout hosteado, y `purchase`
 * está en `gtm.ts`.
 *
 * Los nombres, los campos y las cuentas son los mismos que usan las demás
 * tiendas de Hermes, para que un reporte compare peras con peras:
 *  - `price` es lo que se cobra por unidad y `discount` lo que se descontó.
 *  - `value` es la suma de `price` × `quantity`: con descuentos, SIN el envío.
 *  - `item_id` es la variante, como en el carrito y en la compra.
 *
 * Dos pasos: `gtm…From` arma el evento (es lógica pura: anda en el servidor y en
 * el navegador) y `trackGtm` lo empuja al `dataLayer` (sólo en el navegador).
 * Medir nunca frena la tienda: nada de esto tira. Con un dato que no se entiende
 * no hay evento (null).
 */

/** Un producto como lo pide GA4. */
export interface GtmItem {
  item_name: string;
  item_id: string;
  price: number;
  item_brand: string;
  item_category: string;
  item_variant: string;
  item_list_name?: string;
  item_list_id?: string;
  affiliation: string;
  coupon: string | null;
  discount: number;
  quantity: number;
  index?: number;
  [campo: string]: unknown;
}

export interface GtmEvent<N extends string = string> {
  event: N;
  ecommerce: { items?: GtmItem[]; [campo: string]: unknown };
}

/** Una búsqueda: lo que escribió la persona, tal cual. */
export interface GtmSearchEvent {
  event: 'search';
  search_term: string;
}

/**
 * Se abrió la guía de talles de una ficha. Los datos van sueltos, sin
 * `ecommerce`, y son los del `view_item` de esa ficha: con otro `item_id` GA4 no
 * cruza los dos eventos del mismo producto.
 */
export interface GtmSizeGuideEvent {
  event: 'click_tabla_talle';
  item_id: string;
  item_name: string;
  item_category: string;
}

/** Un listado: la categoría (`id` = su slug) o la búsqueda. */
export interface GtmList {
  id: string | number;
  name: string;
}

/** La lista de los resultados de búsqueda, la misma en todas las tiendas. */
export const GTM_SEARCH_LIST: GtmList = { id: 'search_results', name: 'SEARCH RESULTS' };

/**
 * El `item_brand` de la tienda: su tenant (`HERMES_TENANT`), sin `-outlet`.
 * Es el que ya trae el `ga4_item` del carrito.
 */
export const gtmBrandFrom = (tenant: string | null | undefined): string =>
  (tenant ?? '').trim().replace(/-outlet$/, '');

type Precios = {
  non_formatted_price?: number | null;
  non_formatted_special_price?: number | null;
  /** `false` = el especial está vencido aunque venga. */
  has_special_price?: boolean | null;
};

type Propiedad = {
  name?: string | null;
  option_id?: number | null;
  available_options?: ReadonlyArray<{ id: number; description?: string | null }> | null;
};

/** Un producto de `catalog.products`, `catalog.search` o `catalog.product`. */
export interface GtmProduct {
  title?: string | null;
  /** El del buscador; en los demás viene adentro de `variant`. */
  variant_id?: number | null;
  variant?: unknown;
  main_property?: unknown;
  ga4_category?: string | null;
}

export interface GtmViewOptions {
  /** `gtmBrandFrom(process.env.HERMES_TENANT)`. */
  brand: string;
  currency?: string;
}

export interface GtmViewItemOptions extends GtmViewOptions {
  /** La categoría de la miga de pan, la más específica. */
  category?: string | null;
  /** Otro color: la respuesta de `catalog.changeVariant`. */
  variant?: (Precios & { variant_id?: number | null }) | null;
  /** La opción de color elegida (su `option_id`). */
  optionId?: number | null;
}

export interface GtmViewItemListOptions extends GtmViewOptions {
  list: GtmList;
  /** La posición del primero en la lista completa: `porPagina * (pagina - 1)`. */
  startIndex?: number;
}

/** Un dato raro no puede tirar la página: se queda sin evento. */
const seguro =
  <A extends unknown[], R>(f: (...a: A) => R | null) =>
  (...a: A): R | null => {
    try {
      return f(...a);
    } catch {
      return null;
    }
  };

const numero = (v: unknown): number => {
  const n = Number(v);
  return Number.isFinite(n) ? n : 0;
};
const centavos = (v: number) => Math.round(v * 100) / 100;

/** El precio que se cobra y el de lista. */
function precios(v: Precios) {
  const lista = numero(v.non_formatted_price);
  const especial = numero(v.non_formatted_special_price);
  const oferta = v.has_special_price !== false && especial > 0 && especial < lista;
  return { final: oferta ? especial : lista, descuento: oferta ? centavos(lista - especial) : 0 };
}

/**
 * El color que se muestra. En la ficha, «Color: Negro», como en el carrito y la
 * compra; en un listado la API manda sólo el valor.
 */
function colorDe(p: Propiedad | null | undefined, optionId?: number | null): string {
  if (!p) return '';
  const id = optionId ?? p.option_id;
  const elegida = p.available_options?.find((o) => String(o.id) === String(id));
  if (!elegida) return p.name ?? '';
  const valor = elegida.description ?? '';
  return valor && p.name ? `${p.name}: ${valor}` : valor;
}

function itemDe(
  p: GtmProduct,
  o: { brand: string; category?: string | null; list?: GtmList; index?: number } & Pick<GtmViewItemOptions, 'variant' | 'optionId'>,
): GtmItem | null {
  const v = (p.variant ?? {}) as Precios & { id?: number | null; main_property?: Propiedad | null };
  const id = o.variant?.variant_id ?? p.variant_id ?? v.id;
  if (!id) return null;
  const { final, descuento } = precios(o.variant ?? v);
  return {
    item_name: p.title ?? '',
    item_id: String(id),
    price: final,
    item_brand: o.brand,
    item_category: p.ga4_category?.trim() || o.category || '',
    item_variant: colorDe((p.main_property ?? v.main_property) as Propiedad | null | undefined, o.optionId),
    ...(o.list ? { item_list_name: o.list.name, item_list_id: String(o.list.id) } : {}),
    affiliation: 'Tienda Online',
    coupon: null,
    discount: descuento,
    quantity: 1,
    ...(o.index !== undefined ? { index: o.index } : {}),
  };
}

/** La ficha de producto. Uno por color que se muestra. */
export const gtmViewItemFrom = seguro(
  (product: GtmProduct, options: GtmViewItemOptions): GtmEvent<'view_item'> | null => {
    const item = itemDe(product, options);
    return item && { event: 'view_item', ecommerce: { currency: options.currency ?? 'ARS', value: item.price, items: [item] } };
  },
);

/** Abrir la guía de talles: el `view_item` de la ficha → `click_tabla_talle`. */
export const gtmSizeGuideFrom = seguro((viewItem: GtmEvent | null | undefined): GtmSizeGuideEvent | null => {
  const item = viewItem?.event === 'view_item' ? viewItem.ecommerce.items?.[0] : null;
  if (!item?.item_id) return null;
  return { event: 'click_tabla_talle', item_id: item.item_id, item_name: item.item_name, item_category: item.item_category };
});

/** Mostrar los resultados de una búsqueda, los haya o no. Sin término = null. */
export const gtmSearchFrom = seguro((term: string | null | undefined): GtmSearchEvent | null => {
  const search_term = (term ?? '').trim().replace(/\s+/g, ' ');
  return search_term ? { event: 'search', search_term } : null;
});

/** Un listado (categoría o búsqueda), con la posición de cada producto. Vacío = null. */
export const gtmViewItemListFrom = seguro(
  (products: readonly GtmProduct[], options: GtmViewItemListOptions): GtmEvent<'view_item_list'> | null => {
    const { list, brand, currency = 'ARS', startIndex = 0 } = options;
    // En la búsqueda la categoría del producto no se sabe: va el nombre de la lista.
    const items = products.flatMap((p, i) => itemDe(p, { brand, list, category: list.name, index: startIndex + i }) ?? []);
    if (!items.length) return null;
    return {
      event: 'view_item_list',
      ecommerce: { item_list_id: String(list.id), item_list_name: list.name, currency, items },
    };
  },
);

/** Tocar un producto de un listado: sale con la misma lista, posición y precio. */
export const gtmSelectItemFrom = seguro(
  (list: GtmEvent<'view_item_list'>, variantId: number | string): GtmEvent<'select_item'> | null => {
    const item = list.ecommerce.items?.find((i) => i.item_id === String(variantId));
    if (!item) return null;
    const { item_list_id, item_list_name, currency } = list.ecommerce;
    return {
      event: 'select_item',
      ecommerce: { currency, value: item.price, item_list_id, item_list_name, items: [item] },
    };
  },
);

/** El `ga4_item` que arma la API en el carrito. */
export interface GtmCartItem {
  item_name?: string | null;
  item_id: string;
  price: number;
  quantity: number;
  item_list_name?: string | null;
  item_list_id?: string | null;
  [campo: string]: unknown;
}

/**
 * La API completa la lista con el producto mismo, que no es una lista: se saca.
 * Va la que pase quien llama, si la sabe.
 */
function conLista(base: GtmCartItem, list?: GtmList | null): GtmItem {
  const item = { ...base } as unknown as GtmItem;
  if (list) {
    item.item_list_name = list.name;
    item.item_list_id = String(list.id);
  } else if (item.item_list_name === item.item_name || item.item_list_id === item.item_id) {
    delete item.item_list_name;
    delete item.item_list_id;
  }
  return item;
}

/**
 * Agregar al carrito: la respuesta de `cart.addLine` → el evento, con las
 * unidades que ENTRARON (pueden ser menos que las pedidas). Va en la Server
 * Action, que se lo devuelve al navegador.
 */
export const gtmAddToCartFrom = seguro(
  (
    added: { ga4_item?: GtmCartItem | null; event_id_add_to_cart?: string | null },
    options: { list?: GtmList | null; currency?: string } = {},
  ): GtmEvent<'add_to_cart'> | null => {
    if (!added.ga4_item) return null;
    const item = conLista(added.ga4_item, options.list);
    return {
      event: 'add_to_cart',
      ecommerce: {
        currency: options.currency ?? 'ARS',
        value: centavos(numero(item.price) * (item.quantity || 1)),
        items: [item],
        event_id_add_to_cart: added.event_id_add_to_cart ?? '',
      },
    };
  },
);

/**
 * Sacar un producto del carrito o bajarle la cantidad. `line` es la línea como
 * estaba ANTES y `units` cuántas se sacaron. Subir la cantidad no es un evento:
 * con `units` en 0 o menos da null.
 */
export const gtmRemoveFromCartFrom = seguro(
  (
    line: { ga4_item?: GtmCartItem | null },
    units: number,
    options: { currency?: string } = {},
  ): GtmEvent<'remove_from_cart'> | null => {
    if (!line.ga4_item || !(units > 0)) return null;
    const item = { ...conLista(line.ga4_item), quantity: units };
    return {
      event: 'remove_from_cart',
      ecommerce: { currency: options.currency ?? 'ARS', value: centavos(numero(item.price) * units), items: [item] },
    };
  },
);

/** Lo que hace falta del carrito (`cart.get`). */
export interface GtmCart {
  currency?: string | null;
  has_entries?: boolean;
  total_cents?: number | null;
  items: ReadonlyArray<{ ga4_item?: GtmCartItem | null }>;
}

/**
 * Reparte el descuento del carrito (promoción, cupón) entre los productos, en
 * proporción a lo que vale cada línea y en centavos: la suma cierra exacta con
 * `objetivo`, lo que se paga por los productos. Lo que no divide va a la última.
 */
function netear(items: GtmItem[], objetivo: number | null): GtmItem[] {
  const unidades = items.map((i) => numero(i.quantity));
  const brutos = items.map((i, n) => Math.round(numero(i.price) * 100) * unidades[n]);
  const suma = brutos.reduce((a, b) => a + b, 0);
  if (objetivo === null || !Number.isFinite(objetivo) || objetivo < 0 || suma <= 0) return items;
  const descuento = suma - Math.round(objetivo);
  if (descuento <= 0) return items;
  let repartido = 0;
  return items.map((item, n) => {
    const cantidad = unidades[n];
    const proporcional = Math.floor((descuento * brutos[n]) / suma);
    const parte =
      n === items.length - 1 ? descuento - repartido : cantidad > 0 ? proporcional - (proporcional % cantidad) : 0;
    repartido += parte;
    if (!(cantidad > 0)) return item;
    const neto = (brutos[n] - parte) / cantidad / 100;
    return { ...item, price: neto, discount: centavos(numero(item.price) - neto) };
  });
}

/** Σ `price` × `quantity`, en centavos por línea. */
export const gtmValue = (items: ReadonlyArray<{ price: number; quantity: number }>): number =>
  items.reduce((suma, i) => suma + Math.round(numero(i.price) * numero(i.quantity) * 100), 0) / 100;

function delCarrito(cart: GtmCart | null | undefined) {
  if (!cart || cart.has_entries === false) return null;
  const items = cart.items.flatMap((l, index) => (l.ga4_item ? [{ ...l.ga4_item, index } as unknown as GtmItem] : []));
  if (!items.length) return null;
  // Con una línea sin `ga4_item`, el total incluye plata que no está en los productos.
  const completo = items.length === cart.items.length && cart.total_cents != null;
  const netos = netear(items, completo ? Number(cart.total_cents) : null);
  return { currency: cart.currency ?? 'ARS', value: gtmValue(netos), items: netos };
}

/** Ver el carrito. Vacío = null. */
export const gtmViewCartFrom = seguro((cart: GtmCart | null | undefined): GtmEvent<'view_cart'> | null => {
  const c = delCarrito(cart);
  return c && { event: 'view_cart', ecommerce: c };
});

/** Tocar «Finalizar compra» en el carrito. El checkout hosteado no lo manda. */
export const gtmBeginCheckoutFrom = seguro((cart: GtmCart | null | undefined): GtmEvent<'begin_checkout'> | null => {
  const c = delCarrito(cart);
  return c && { event: 'begin_checkout', ecommerce: { currency: c.currency, value: c.value, coupon: null, items: c.items } };
});

/**
 * Empuja un evento al `dataLayer`. Va en el navegador. Devuelve si lo empujó y
 * nunca tira. Sin `dataLayer` (lo crea el script de `gtmScript`: la marca no tiene
 * contenedor) o con null, no hace nada.
 */
export function trackGtm(event: GtmEvent | GtmSearchEvent | GtmSizeGuideEvent | null | undefined): boolean {
  try {
    if (!event || typeof window === 'undefined') return false;
    const { dataLayer } = window as unknown as { dataLayer?: unknown };
    if (!Array.isArray(dataLayer)) return false;
    // Sin esto GTM mezcla los campos del evento anterior con los de éste.
    dataLayer.push({ ecommerce: null });
    dataLayer.push(event);
    return true;
  } catch {
    return false;
  }
}

/** La última búsqueda medida, por dirección. Vive lo que vive la página cargada. */
let busquedaMedida = '';

/**
 * Empuja el `search` de la página de resultados, una vez por búsqueda: volver a
 * dibujarla, volver de una ficha o pasar de página (`page`, `page_number`,
 * `pagina`) no la repiten. Otro término, filtro u orden, sí. Va en el navegador,
 * con la dirección de los resultados ya puesta, y nunca tira.
 */
export function trackGtmSearch(search: GtmSearchEvent | null | undefined): boolean {
  try {
    if (!search || typeof window === 'undefined') return false;
    const query = new URLSearchParams(window.location.search);
    for (const pagina of ['page', 'page_number', 'pagina']) query.delete(pagina);
    const busqueda = `${window.location.pathname}?${query}`;
    if (busqueda === busquedaMedida || !trackGtm(search)) return false;
    busquedaMedida = busqueda;
    return true;
  } catch {
    return false;
  }
}

/** «Guía de talles», «TABLA DE TALLES», «Guia talle y cuidados». «Detalles» o «¿Qué talle soy?», no. */
const GUIA_DE_TALLES = /\b(guia|tabla)s? (de )?(los )?talles?\b/;

/** ¿Este título es el de la guía de talles? No mira acentos, mayúsculas ni espacios. */
export function isSizeGuideTitle(title: string | null | undefined): boolean {
  const plano = String(title ?? '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/\s+/g, ' ');
  return GUIA_DE_TALLES.test(plano.toLowerCase());
}

/**
 * El control de la guía que se está por ABRIR con este toque, si es uno:
 *  - lo marcado con `data-guia-de-talles` (un botón propio, con cualquier texto);
 *  - la solapa (`<summary>`) cuyo título es el de la guía. Adentro de una ventana
 *    no: ahí es una solapa de la guía que ya se abrió.
 */
function abreLaGuia(tocado: Element): boolean {
  const summary = tocado.closest('summary');
  const marcado = tocado.closest('[data-guia-de-talles]');
  // Con la marca en el <details>, lo que abre es su título, no el contenido.
  const control =
    (marcado?.tagName === 'DETAILS' ? summary : marcado) ??
    (summary && isSizeGuideTitle(summary.textContent) && !summary.closest('dialog,[role="dialog"],[aria-modal="true"]')
      ? summary
      : null);
  if (!control) return false;
  // Ya estaba abierta: este toque la cierra (o no hace nada).
  return !(
    control.closest('summary')?.parentElement?.hasAttribute('open') ||
    control.getAttribute('aria-expanded') === 'true' ||
    control.getAttribute('aria-selected') === 'true'
  );
}

/**
 * Mide la guía de talles de la ficha: desde que se llama, empuja
 * `click_tabla_talle` cada vez que alguien la abre (con el mouse, el dedo o el
 * teclado). Cerrarla no cuenta. Recibe el `view_item` de esa ficha y devuelve la
 * función que deja de escuchar, para un `useEffect`:
 *
 * ```tsx
 * useEffect(() => watchGtmSizeGuide(viewItem), [viewItem]);
 * ```
 *
 * Reconoce sola la solapa (`<details>`) titulada «Guía de talles» o «Tabla de
 * talles». A un botón propio, o a una solapa con otro título, ponele
 * `data-guia-de-talles`. Con null (sin contenedor) no escucha. Nunca tira.
 */
export function watchGtmSizeGuide(viewItem: GtmEvent | null | undefined): () => void {
  const evento = gtmSizeGuideFrom(viewItem);
  if (!evento || typeof document === 'undefined') return () => {};
  const alTocar = (e: MouseEvent) => {
    try {
      // Después del toque: los tags no demoran la guía.
      if (abreLaGuia(e.target as Element)) setTimeout(() => trackGtm(evento));
    } catch {
      // Medir nunca frena la tienda.
    }
  };
  // En captura: ve la solapa como estaba antes del toque, y no la tapa un `stopPropagation`.
  document.addEventListener('click', alTocar, true);
  return () => document.removeEventListener('click', alTocar, true);
}
