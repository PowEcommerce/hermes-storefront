// Cuánto mide cada foto de la tienda en la pantalla (el `sizes` del <img>): con
// eso el navegador elige cuál de los tamaños del CDN bajar. Salen de las grillas
// de abajo: si cambiás una (columnas, márgenes, el ancho de la página), cambiá
// también su línea acá, o las fotos se van a ver borrosas o a pesar de más.
//
// Los TAMAÑOS no se eligen: son los de `@hermesecommerce/storefront/fotos`
// (README, «Fotos»).
import type { BlockSpan } from '@hermesecommerce/storefront';

/** El contenido de la página (app/layout.tsx): `max-w-6xl` menos 16 de margen a cada lado. */
const PAGINA = 1120;
/** Desde acá la página ya no crece: 1120 más los márgenes. */
const PAGINA_ENTERA = 1152;
const MARGENES = 32;

export const SIZES = {
  /** Dos columnas en celular y cuatro en compu (components/ProductCard.tsx). */
  grilla: '(min-width: 1152px) 268px, (min-width: 768px) calc(25vw - 20px), calc(50vw - 24px)',
  /** La misma, al lado de los filtros (components/plp/Plp.tsx). */
  grillaConFiltros: '(min-width: 1152px) 198px, (min-width: 768px) calc(25vw - 90px), calc(50vw - 24px)',
  /** El carrusel de productos (components/blocks/SkuCarouselBlock.tsx). */
  carrusel: '(min-width: 768px) 260px, calc(46vw - 15px)',
  /** La primera foto de la ficha, y las demás de a dos (app/productos/[slug]/page.tsx). */
  ficha: '(min-width: 1152px) 540px, (min-width: 768px) calc(50vw - 36px), calc(100vw - 32px)',
  fichaDeADos: '(min-width: 1152px) 266px, (min-width: 768px) calc(25vw - 22px), calc(50vw - 20px)',
  /** Un look de «Shop the Look» (--look en Looks.module.css). */
  look: '(min-width: 445px) 413px, calc(100vw - 32px)',
  /**
   * El detalle de un producto para regalar. 98 y no 100: a todo el ancho, los Android
   * más comunes necesitan 1081 px y bajarían la foto de 1440 en lugar de la de 1080.
   */
  detalle: '(min-width: 768px) 384px, 98vw',
  /** El logo del header: 32 de alto (components/Header.tsx). Si el tuyo es muy apaisado, subilo. */
  logo: '160px',
  carrito: '80px',
  buscador: '48px',
} as const;

const redondo = (n: number) => Math.round(n * 100) / 100;
/** `vw` de la ventana más (o menos) unos px. */
const medida = (vw: number, px: number) => `calc(${redondo(vw)}vw ${px < 0 ? '-' : '+'} ${Math.abs(Math.round(px))}px)`;

export interface EnElBloque {
  /** Qué parte del ancho del bloque ocupa en compu (1 = entero). En celular va siempre entero. */
  parte?: number;
  /**
   * La foto de compu, apaisada, llenando una caja alta en el celular: se ve sólo
   * una parte, así que hace falta una vez y media el ancho.
   */
  recortada?: boolean;
}

/** El `sizes` de una foto en un bloque de la grilla de 12 (components/blocks/PageBlocks.tsx: 24 entre columnas, 16 en celular). */
export function sizesDeBloque({ xs, md }: BlockSpan, { parte = 1, recortada = false }: EnElBloque = {}): string {
  const compu = (md / 12) * parte;
  const celular = (xs / 12) * (recortada ? 1.5 : 1);
  const entre = 24 * parte;
  return [
    `(min-width: ${PAGINA_ENTERA}px) ${Math.round((PAGINA + 24) * compu - entre)}px`,
    `(min-width: 768px) ${medida(100 * compu, (24 - MARGENES) * compu - entre)}`,
    medida(100 * celular, (16 - MARGENES) * celular - 16 * (recortada ? 1.5 : 1)),
  ].join(', ');
}

/** El de cada tarjeta en la fila de productos de «Armá tu bloque» (canvas/FilaDeTarjetas.module.css). */
export function sizesDeFilaDeTarjetas(md: number, parte: number, columnas: number): string {
  const fila = (PAGINA + 24) * (md / 12) * parte;
  return `(min-width: 992px) ${Math.round(fila / columnas)}px, calc(45vw - 18px)`;
}
