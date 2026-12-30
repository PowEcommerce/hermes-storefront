// «Shop the Look» (`PageBlock::ShopTheLook`), las reglas: qué looks se dibujan
// con lo que manda la API, qué productos hay que pedir y de qué lado de la foto
// va cada ficha. Sin React ni imports de servidor: lo usan lib/content.ts,
// components/blocks/ShopTheLookBlock.tsx y los tests.
//
// Todo lo que llega se vuelve a mirar: un look sin foto o sin puntos se saltea y
// el resto se dibuja. Nunca tira un error.
import type { SkuProduct } from '@hermesecommerce/storefront';

export const TIPO_SHOP_THE_LOOK = 'PageBlock::ShopTheLook';

/** Un punto sobre la foto: el SKU de la prenda y su lugar, en % (0 a 100). */
export interface Punto {
  sku: string;
  x: number;
  y: number;
}

export interface Look {
  foto: string;
  fotoCelular: string | null;
  alt: string;
  puntos: Punto[];
}

export interface ShopTheLook {
  titulo: string;
  bajada: string | null;
  looks: Look[];
}

const texto = (v: unknown): string | null => (typeof v === 'string' && v.trim() ? v.trim() : null);

const registros = (v: unknown): Record<string, unknown>[] =>
  Array.isArray(v) ? v.filter((x): x is Record<string, unknown> => typeof x === 'object' && x !== null) : [];

const porcentaje = (v: unknown): number | null => {
  const n = Number.parseFloat(String(v ?? '').replace(',', '.'));
  return Number.isFinite(n) ? Math.min(100, Math.max(0, n)) : null;
};

const orden = (v: unknown) => Number(v) || 0;

function puntosDe(v: unknown): Punto[] {
  return registros(v).flatMap((p) => {
    const sku = String(p.sku ?? '').trim();
    const x = porcentaje(p.x);
    const y = porcentaje(p.y);
    return sku && x !== null && y !== null ? [{ sku, x, y }] : [];
  });
}

/**
 * Los datos del bloque, con los looks en el orden del backoffice (`posimg`). Sólo
 * quedan los que tienen foto y al menos un punto; sin ninguno (o si el bloque es
 * de otro tipo), null: no se dibuja ni ocupa lugar.
 */
export function leerShopTheLook(bloque: { type: string }): ShopTheLook | null {
  if (bloque.type !== TIPO_SHOP_THE_LOOK) return null;
  const b = bloque as Record<string, unknown>;
  const looks = registros(b.items)
    .sort((a, z) => orden(a.posimg) - orden(z.posimg))
    .flatMap((item): Look[] => {
      const foto = texto(item.image);
      const puntos = puntosDe(item.hotspots);
      return foto && puntos.length ? [{ foto, fotoCelular: texto(item.mobile_image), alt: texto(item.alt) ?? '', puntos }] : [];
    });
  return looks.length ? { titulo: texto(b.title) ?? 'SHOP THE LOOK', bajada: texto(b.subtitle), looks } : null;
}

/** Los SKUs de los «Shop the Look» de una página: entran en su pedido único de productos. */
export const skusDeLosLooks = (bloques: readonly { type: string }[]): string[] => [
  ...new Set(bloques.flatMap((b) => leerShopTheLook(b)?.looks.flatMap((l) => l.puntos.map((p) => p.sku)) ?? [])),
];

type Opcion = NonNullable<NonNullable<SkuProduct['variant']>['options']>[number];

const esColor = (o: Opcion) => /color/i.test(`${o.actable_option_type ?? ''} ${o.name ?? ''}`);

/**
 * ¿El color de la prenda está agotado? El stock de cada talle viene pegado a su
 * descripción (`with_stock: "Mtrue"`) y los colores y talles, de a pares vecinos.
 * Sin talles, manda `total_stock`.
 */
export function estaAgotado(r: SkuProduct): boolean {
  const opciones = r.variant?.options ?? [];
  const color = r.variant?.main_property?.actable_id;
  const conColores = opciones.some(esColor);
  const talles = opciones.filter((o, i) => {
    if (esColor(o)) return false;
    if (!conColores) return true;
    // El par arranca en un lugar par; en algunas marcas el talle va primero.
    return opciones[i % 2 ? i - 1 : i + 1]?.actable_option_id === color;
  });
  const stock = talles.map((t) => t.specific?.with_stock).filter((s) => typeof s === 'string');
  if (stock.length) return !stock.some((s) => /true$/i.test(s));
  return typeof r.total_stock === 'number' && r.total_stock <= 0 && !r.has_store_stock;
}

export type Lado = 'izquierda' | 'derecha';

/**
 * De qué lado de la foto va cada ficha, en compu. Con dos looks en la fila, cada
 * uno las lleva hacia su borde de afuera. Un look solo las reparte: cada una del
 * lado de su punto y, si todos los puntos caen del mismo, mitad y mitad.
 */
export function ladosDeLasFichas(xs: readonly number[], solo: boolean, ladoDelLook: Lado): Lado[] {
  if (!solo) return xs.map(() => ladoDelLook);
  const porPunto = xs.map((x): Lado => (x < 50 ? 'izquierda' : 'derecha'));
  if (xs.length < 2 || porPunto.some((l) => l !== porPunto[0])) return porPunto;
  return xs.map((_, i): Lado => (i < Math.ceil(xs.length / 2) ? 'izquierda' : 'derecha'));
}
