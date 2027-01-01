// Cuánto mide cada foto de la tienda en la pantalla (el `sizes` del <img>): con
// eso el navegador elige cuál de los tamaños del CDN bajar. Salen de las hojas de
// estilo de cada componente: si cambiás una grilla (columnas, márgenes), cambiá
// también su línea acá, o las fotos se van a ver borrosas o a pesar de más.
//
// Los TAMAÑOS no se eligen: son los de `@hermesecommerce/storefront/fotos`
// (README, «Fotos»).
import type { BlockSpan } from '@hermesecommerce/storefront';

/**
 * Una foto a todo el ancho del celular. 98 y no 100: con el 100, los Android más
 * comunes necesitan 1081 px y bajarían la foto de 1440 en lugar de la de 1080.
 */
const A_SANGRE = 0.98;

export const SIZES = {
  /** Dos columnas en celular, tres en compu y cuatro desde 1680 (ProductCard.module.css). */
  grilla: '(min-width: 1680px) calc(25vw - 40px), (min-width: 768px) calc(33.33vw - 42px), calc(50vw - 20px)',
  /** Las filas de productos: tarjetas de 436, y 153 en celular (.filaItem, .relacionadoItem). */
  carrusel: '(min-width: 768px) 436px, 153px',
  /** La fila de media pantalla: una tarjeta por vez (.filaColumna). */
  carruselDeAUna: '(min-width: 768px) 436px, calc(100vw - 32px)',
  /** La galería de la ficha: de a dos al lado de la columna de compra; una sola, hasta 640 (Producto.module.css). */
  ficha: '(min-width: 768px) calc(50vw - 206px), 98vw',
  fichaUna: '(min-width: 1048px) 640px, (min-width: 768px) calc(100vw - 408px), 98vw',
  /** Las categorías de la home de ejemplo (app/home.module.css). */
  categorias: '(min-width: 768px) calc(33.33vw - 42px), calc(50vw - 20px)',
  /** El logo: 180 de ancho como mucho en el header (Header.module.css), y a todo el ancho en el pie. */
  logo: '(min-width: 768px) 180px, 140px',
  logoDelPie: '98vw',
  /** Las categorías del menú, en compu y en celular. */
  menu: '300px',
  menuCelular: 'calc(100vw - 32px)',
  /** Los productos del buscador: cinco en compu y tres en celular (SearchPanel.module.css). */
  buscador: '(min-width: 768px) 179px, calc(33.33vw - 22px)',
  /** Un look de «Shop the Look» (--look en Looks.module.css). */
  look: '(min-width: 445px) 413px, calc(100vw - 32px)',
  /** El detalle de un producto para regalar (ParaRegalar.module.css). */
  detalle: '(min-width: 1008px) 524px, (min-width: 768px) 52vw, 98vw',
  carrito: '80px',
} as const;

const vw = (parte: number) => `${Math.round(parte * 10_000) / 100}vw`;

export interface EnElBloque {
  /** Qué parte del ancho del bloque ocupa en compu (1 = entero). En celular va siempre entero. */
  parte?: number;
  /** Desde qué ancho de ventana ocupa sólo esa parte; antes, el bloque entero. */
  desde?: number;
  /**
   * La foto de compu, apaisada, llenando una caja alta en el celular: se ve sólo
   * una parte, así que hace falta una vez y media el ancho.
   */
  recortada?: boolean;
}

/** El `sizes` de una foto en un bloque de la grilla de 12, a sangre (components/blocks/PageBlocks.tsx). */
export function sizesDeBloque({ xs, md }: BlockSpan, { parte = 1, desde = 768, recortada = false }: EnElBloque = {}): string {
  const compu = desde > 768 ? `(min-width: ${desde}px) ${vw((md / 12) * parte)}, (min-width: 768px) ${vw(md / 12)}` : `(min-width: 768px) ${vw((md / 12) * parte)}`;
  return `${compu}, ${vw((xs / 12) * A_SANGRE * (recortada ? 1.5 : 1))}`;
}

/** El de cada tarjeta en la fila de productos de «Armá tu bloque» (canvas/FilaDeTarjetas.module.css). */
export function sizesDeFilaDeTarjetas(md: number, parte: number, columnas: number): string {
  return `(min-width: 992px) ${vw(((md / 12) * parte) / columnas)}, calc(45vw - 18px)`;
}
