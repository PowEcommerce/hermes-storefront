// App «Productos para regalar en carrito»: hasta 3 productos que la tienda
// ofrece en el carrito (una caja, una bolsa, una tarjeta), con un precio
// promocional desde un monto de compra si la marca lo cargó.
//
// Acá sólo se decide QUÉ mostrar: lo que se cobra y los totales salen de la API.
// Lo único que se calcula es lo que falta para el mínimo (con la base que manda
// la API) y el precio sin impuestos del promocional. Sin imports de servidor: lo
// usan la página, el navegador y los tests.
//
// Los tipos son propios: el SDK que instala la tienda puede no traerlos.

/** Lo que la app le suma a cada línea del carrito (sin la app, no vienen). */
export interface LineaParaRegalar {
  /** UNA unidad de la línea sale a este precio (0 = gratis). Hay a lo sumo una en todo el carrito. */
  gift_promo_price_cents?: number | null;
  /** Se agregó desde el bloque: lleva tope de cantidad. */
  gift_product?: boolean;
  /** Cuántas unidades admite la línea. null = sólo el stock. */
  gift_max_quantity?: number | null;
  /** La línea que suma sola una promoción «Ítem gratis» (con o sin la app). No es una compra: ni se agrega ni se quita. */
  promotion_gift?: boolean;
}

/** Lo que la app le suma al carrito. */
export interface CarritoParaRegalar {
  /** La compra sin los productos para regalar: se compara con el mínimo de cada uno. Sin la clave, la app no está. */
  gift_products_base_cents?: number;
}

/** Un producto de `GET v2/cart/gift_products`. */
export interface ProductoParaRegalar {
  variant_id: number;
  item_id: number;
  title: string;
  /** La bajada que cargó la marca. '' = sin bajada. */
  tagline: string;
  images: string[];
  /** HTML del backoffice, ya sanitizado (app/api/carrito/regalos). */
  description: string;
  price_cents: number;
  price_without_tax_cents: number | null;
  /** 0 = ya no se vende: viene sólo si está en el carrito, para poder sacarlo. */
  stock: number;
  /** `one`: una unidad por compra. `free`: hasta una por cada producto de la compra. */
  quantity: 'one' | 'free';
  show_in_cart: boolean;
  /** Van de a par: con uno solo no hay precio promocional. */
  min_cents: number | null;
  promo_price_cents: number | null;
}

export interface ProductosParaRegalar {
  title: string;
  products: ProductoParaRegalar[];
}

const texto = (v: unknown) => (typeof v === 'string' ? v.trim() : '');
const entero = (v: unknown) => (typeof v === 'number' && Number.isFinite(v) && v >= 0 ? Math.round(v) : null);

function leerProducto(crudo: unknown): ProductoParaRegalar | null {
  if (!crudo || typeof crudo !== 'object') return null;
  const p = crudo as Record<string, unknown>;
  const variant_id = entero(p.variant_id);
  const item_id = entero(p.item_id);
  const price_cents = entero(p.price_cents);
  const title = texto(p.title);
  if (!variant_id || !item_id || price_cents === null || !title) return null;
  const minimo = entero(p.min_cents);
  const promo = entero(p.promo_price_cents);
  // Las mismas condiciones que la API: con otro caso no hay promoción, así que no se anuncia.
  const conPromo = minimo !== null && minimo > 0 && promo !== null && promo < price_cents;
  return {
    variant_id,
    item_id,
    title,
    tagline: texto(p.tagline),
    images: Array.isArray(p.images) ? p.images.filter((i): i is string => typeof i === 'string' && i !== '') : [],
    description: texto(p.description),
    price_cents,
    price_without_tax_cents: entero(p.price_without_tax_cents),
    stock: entero(p.stock) ?? 0,
    quantity: p.quantity === 'free' ? 'free' : 'one',
    show_in_cart: p.show_in_cart === true,
    min_cents: conPromo ? minimo : null,
    promo_price_cents: conPromo ? promo : null,
  };
}

/** La respuesta de la API, revisada. null = no hay nada para ofrecer. */
export function leerProductosParaRegalar(crudo: unknown): ProductosParaRegalar | null {
  const r = (crudo ?? {}) as { title?: unknown; products?: unknown };
  const title = texto(r.title);
  if (!title || !Array.isArray(r.products)) return null;
  const products = r.products.map(leerProducto).filter((p): p is ProductoParaRegalar => p !== null);
  return products.length ? { title, products } : null;
}

/** Lo más que se suma de una vez (`agregar`, en app/carrito/actions.ts). */
export const TOPE_POR_ALTA = 99;

/** Lo que se mira de una línea del carrito. */
interface Linea extends LineaParaRegalar {
  id: number;
  variant_id: number;
  quantity: number;
  gift_card?: boolean;
}

export type AvisoDePromo =
  /** Todavía no llega al mínimo: le falta esto. */
  | { tipo: 'falta'; faltanCents: number; promoCents: number }
  /** La tiene, o la tendría al agregarlo. */
  | { tipo: 'alcanzado'; minimoCents: number; promoCents: number };

export interface EstadoParaRegalar<L extends Linea = Linea> {
  producto: ProductoParaRegalar;
  /** Sus líneas en el carrito. Vacío = no se agregó. */
  lineas: L[];
  /** Unidades en el carrito. */
  cantidad: number;
  /** El precio de la unidad promocional; null = va a precio normal. */
  promoCents: number | null;
  aviso: AvisoDePromo | null;
  /** Agregarlo le saca la promoción a este otro. */
  leSacaLaPromoA: string | null;
  /** Cuántas unidades se pueden agregar. */
  maximo: number;
}

/**
 * Cuál de estos se lleva la promoción (una sola unidad por compra): el que más
 * ahorra entre los que llegan a su mínimo y, si empatan, el que se agregó
 * primero. Es la regla de la API, para no prometer un precio que no va a dar.
 */
function quienRecibe(agregados: ProductoParaRegalar[], baseCents: number): number | null {
  let gana: { id: number; ahorro: number } | null = null;
  for (const p of agregados) {
    if (p.min_cents === null || p.promo_price_cents === null || baseCents < p.min_cents) continue;
    const ahorro = p.price_cents - p.promo_price_cents;
    if (!gana || ahorro > gana.ahorro) gana = { id: p.variant_id, ahorro };
  }
  return gana?.id ?? null;
}

/**
 * Qué muestra cada producto en el carrito. Agregado, manda lo que contestó la
 * API en su línea; sin agregar, lo que pasaría si se agrega.
 */
export function estadosParaRegalar<L extends Linea>(productos: ProductoParaRegalar[], todas: L[], baseCents: number): EstadoParaRegalar<L>[] {
  // El ítem gratis de una promoción no cuenta como artículo, aunque sea la misma variante que uno del bloque.
  const lineas = todas.filter((l) => !l.promotion_gift);
  const porVariante = new Map(productos.map((p) => [p.variant_id, p]));
  // No cuentan como producto de la compra: los de regalar y las gift cards.
  const articulos = lineas.reduce((n, l) => (porVariante.has(l.variant_id) || l.gift_card ? n : n + l.quantity), 0);
  // El id de la línea crece con cada alta: es el orden en que se agregaron.
  const agregados = [...lineas].sort((a, b) => a.id - b.id).flatMap((l) => porVariante.get(l.variant_id) ?? []);
  const conLaPromo = lineas.find((l) => l.gift_promo_price_cents != null);

  return productos.flatMap((producto) => {
    const suyas = lineas.filter((l) => l.variant_id === producto.variant_id);
    if (!producto.show_in_cart || (producto.stock <= 0 && !suyas.length)) return [];

    const candidatos = suyas.length ? agregados : [...agregados, producto];
    const { min_cents: minimo, promo_price_cents: promo } = producto;
    let promoCents: number | null = null;
    if (suyas.length) promoCents = suyas.find((l) => l.gift_promo_price_cents != null)?.gift_promo_price_cents ?? null;
    else if (articulos > 0 && quienRecibe(candidatos, baseCents) === producto.variant_id) promoCents = promo;

    let aviso: AvisoDePromo | null = null;
    if (minimo !== null && promo !== null) {
      if (promoCents !== null) aviso = { tipo: 'alcanzado', minimoCents: minimo, promoCents };
      else if (baseCents < minimo && quienRecibe(candidatos, minimo) === producto.variant_id)
        aviso = { tipo: 'falta', faltanCents: minimo - baseCents, promoCents: promo };
    }
    const desplazado = !suyas.length && promoCents !== null && conLaPromo ? porVariante.get(conLaPromo.variant_id) : undefined;

    return [
      {
        producto,
        lineas: suyas,
        cantidad: suyas.reduce((n, l) => n + l.quantity, 0),
        promoCents,
        aviso,
        leSacaLaPromoA: desplazado?.title ?? null,
        maximo: producto.quantity === 'one' ? 1 : Math.max(1, Math.min(articulos, producto.stock, TOPE_POR_ALTA)),
      },
    ];
  });
}

/**
 * El precio sin impuestos de la unidad que se muestra: si le toca el
 * promocional, en la misma proporción que el normal (la alícuota la pone la
 * API). null = no se muestra: la API no lo mandó, o sale gratis.
 */
export function sinImpuestosCents({ producto, promoCents }: Pick<EstadoParaRegalar, 'producto' | 'promoCents'>): number | null {
  const normal = producto.price_without_tax_cents;
  if (normal === null || promoCents === null) return normal;
  if (promoCents === 0) return null;
  return Math.round((normal * promoCents) / producto.price_cents);
}

/** El tope de cantidad, en palabras. */
export const textoDelTope = (maximo: number) => (maximo === 1 ? 'Una unidad por compra.' : `Hasta ${maximo} unidades por compra.`);
