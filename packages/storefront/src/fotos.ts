/**
 * `@hermesecommerce/storefront/fotos` — las fotos del CDN de Hermes, en los
 * tamaños fijos de la plataforma.
 *
 * El CDN achica la foto y elige el formato (AVIF o WebP según el navegador).
 * Cada combinación de foto, ancho y calidad se factura una vez por mes: por eso
 * acá no se pide un ancho, se dice PARA QUÉ es la foto (`UsoDeFoto`) y los
 * anchos salen de una lista cerrada, la misma para todas las tiendas.
 *
 * Sin React ni nada del navegador al importarlo: sirve en el servidor y en el cliente.
 */

/** Para qué es la foto:
 *  - `miniatura`: carrito, buscador, menú, lista chica;
 *  - `tarjeta`: la tarjeta de producto, en una grilla o un carrusel;
 *  - `ficha`: la foto grande de un producto;
 *  - `banner`: banners, heros y fotos de los bloques. */
export type UsoDeFoto = 'miniatura' | 'tarjeta' | 'ficha' | 'banner';

export interface TamanosDeFoto {
  /** Los anchos que se le ofrecen al navegador, en px, de menor a mayor. */
  readonly anchos: readonly number[];
  readonly calidad: number;
  /** El ancho de `fotoSrc`: para donde entra una sola dirección. */
  readonly unico: number;
}

const tamanos = (anchos: number[], calidad: number, unico: number): TamanosDeFoto =>
  Object.freeze({ anchos: Object.freeze(anchos), calidad, unico });

/**
 * Los únicos tamaños que existen. Sólo de lectura: un ancho más es otra foto
 * facturada por cada una del catálogo, todos los meses.
 *
 * El 664 de la tarjeta es a propósito: cubre dos columnas en un celular de 3x
 * y pesa bastante menos que el escalón siguiente.
 */
export const TAMANOS_DE_FOTO: Readonly<Record<UsoDeFoto, TamanosDeFoto>> = Object.freeze({
  miniatura: tamanos([128, 256, 360, 480], 78, 256),
  tarjeta: tamanos([360, 480, 664], 78, 664),
  ficha: tamanos([880, 1080, 1440], 85, 1080),
  banner: tamanos([768, 1080, 1440, 2000, 2880], 85, 1440),
});

const USOS = Object.keys(TAMANOS_DE_FOTO) as UsoDeFoto[];

/** Nombres parecidos, para el que llega sin pasar por TypeScript. */
const PARECIDOS: readonly [RegExp, UsoDeFoto][] = [
  [/mini|thumb|icon|cart|carrito/, 'miniatura'],
  [/banner|hero|portada|slide|full/, 'banner'],
  [/ficha|detail|detalle|galer|gallery|zoom|pdp/, 'ficha'],
];

/** El uso pedido o, si no existe, el más parecido. Nunca sale un ancho que no esté en la lista. */
function usoDe(uso: unknown): UsoDeFoto {
  if (USOS.includes(uso as UsoDeFoto)) return uso as UsoDeFoto;
  const n = typeof uso === 'string' && uso.trim() === '' ? NaN : Number(uso);
  if (n > 0) return USOS.find((u) => TAMANOS_DE_FOTO[u].anchos.at(-1)! >= n) ?? 'banner';
  const nombre = String(uso).toLowerCase();
  return PARECIDOS.find(([r]) => r.test(nombre))?.[1] ?? 'tarjeta';
}

const CDN = '.powcdn.com';
const TRANSFORMADA = /^\/cdn-cgi\/image\/[^/]+(\/.+)$/;

/** La foto, si el CDN la puede achicar: de un host de Hermes, por https y sin achicar todavía. */
function delCdn(src: string | null | undefined): URL | null {
  if (!src) return null;
  let url: URL;
  try {
    url = new URL(src);
  } catch {
    return null;
  }
  if (url.protocol !== 'https:' || !url.hostname.endsWith(CDN) || url.port || url.username || url.password) return null;
  // `//otro-sitio` o `/https://otro-sitio`: el CDN los tomaría como la dirección de otra foto.
  if (/^\/(\/|cdn-cgi\/|https?:)/i.test(url.pathname)) return null;
  return /\.(jpe?g|png|webp)$/i.test(url.pathname) ? url : null;
}

const conAncho = (url: URL, ancho: number, calidad: number) =>
  `${url.origin}/cdn-cgi/image/width=${ancho},quality=${calidad},format=auto${url.pathname}`;

/**
 * Los anchos que sirven para un archivo de `anchoOriginal` px: el CDN no agranda,
 * así que pasado el primero que lo cubre serían los mismos bytes, cobrados de nuevo.
 */
function anchosPara({ anchos }: TamanosDeFoto, anchoOriginal?: number | null): readonly number[] {
  if (!anchoOriginal || !(anchoOriginal > 0)) return anchos;
  const ultimo = anchos.findIndex((a) => a >= anchoOriginal);
  return ultimo < 0 ? anchos : anchos.slice(0, ultimo + 1);
}

/**
 * El `srcSet` de una foto, para que el navegador elija según su pantalla. Va
 * siempre con `sizes`: lo que mide la caja. `undefined` si no es una foto que
 * el CDN pueda achicar (otro sitio, un SVG, un GIF, una que ya viene achicada).
 *
 * `anchoOriginal`: lo que mide el archivo, si se sabe. Evita pedir de más.
 */
export function fotoSrcSet(src: string | null | undefined, uso: UsoDeFoto, anchoOriginal?: number | null): string | undefined {
  const url = delCdn(src);
  if (!url) return undefined;
  const t = TAMANOS_DE_FOTO[usoDe(uso)];
  return anchosPara(t, anchoOriginal)
    .map((a) => `${conAncho(url, a, t.calidad)} ${a}w`)
    .join(', ');
}

/**
 * Una sola dirección, para donde no entra un `srcSet` (el `poster` de un video,
 * un fondo de CSS). Lo que el CDN no puede achicar vuelve tal cual.
 */
export function fotoSrc<T extends string | null | undefined>(src: T, uso: UsoDeFoto, anchoOriginal?: number | null): T {
  const url = delCdn(src);
  if (!url) return src;
  const t = TAMANOS_DE_FOTO[usoDe(uso)];
  return conAncho(url, Math.min(t.unico, anchosPara(t, anchoOriginal).at(-1)!), t.calidad) as T;
}

export interface PropsDeFoto {
  src: string;
  srcSet?: string;
  sizes?: string;
}

/**
 * Todo lo que lleva un `<img>`:
 *
 *   <img {...fotoProps(p.image, 'tarjeta', '(min-width: 768px) 25vw, 50vw')} alt={p.title} />
 *
 * Una foto que el CDN no puede achicar sale con su `src`, sin `srcSet` ni `sizes`.
 */
export function fotoProps(src: string, uso: UsoDeFoto, sizes: string, anchoOriginal?: number | null): PropsDeFoto {
  const srcSet = fotoSrcSet(src, uso, anchoOriginal);
  return srcSet ? { srcSet, sizes, src: fotoSrc(src, uso, anchoOriginal) } : { src };
}

/** La dirección del archivo original de una foto achicada. Cualquier otra vuelve tal cual. */
export function fotoOriginal(src: string): string {
  try {
    const url = new URL(src);
    const ruta = url.hostname.endsWith(CDN) ? TRANSFORMADA.exec(url.pathname)?.[1] : undefined;
    return ruta ? url.origin + ruta : src;
  } catch {
    return src;
  }
}

/** Le deja a un `<img>` (y a los `<source>` de su `<picture>`) los archivos originales. */
function volverAlOriginal(img: HTMLImageElement): void {
  // Ya es la original: si tampoco carga, no hay otra para probar.
  if (fotoOriginal(img.currentSrc) === img.currentSrc) return;
  const padre = img.parentElement;
  if (padre?.tagName === 'PICTURE') {
    for (const source of Array.from(padre.querySelectorAll('source'))) {
      source.srcset = fotoOriginal(source.srcset.trim().split(/\s+/)[0]);
      source.removeAttribute('sizes');
    }
  }
  const original = fotoOriginal(img.src);
  img.removeAttribute('srcset');
  img.removeAttribute('sizes');
  img.src = original;
}

/**
 * Si el CDN no puede achicar una foto, se muestra la original. Mira todas las
 * de la página, también las que fallaron antes de llamarla y las que se agregan
 * después. Devuelve la función que deja de mirar.
 *
 *   useEffect(() => respaldarFotos(), []);
 */
export function respaldarFotos(doc: Document = document): () => void {
  // El `error` de una foto no sube por el árbol: hay que escucharlo al bajar.
  const alFallar = (e: Event) => {
    const el = e.target as Element | null;
    if (el?.tagName === 'IMG') volverAlOriginal(el as HTMLImageElement);
  };
  doc.addEventListener('error', alFallar, true);
  for (const img of Array.from(doc.images)) if (img.complete && img.naturalWidth === 0 && img.currentSrc) volverAlOriginal(img);
  return () => doc.removeEventListener('error', alFallar, true);
}

/** Las que esperan a que terminen de bajar las fotos que se ven. */
const enEspera = new Map<HTMLImageElement, { primera: HTMLImageElement | null; pedir: () => void }>();

const seVe = (img: HTMLImageElement): boolean => {
  const r = img.getBoundingClientRect();
  return r.width > 0 && r.height > 0 && r.bottom > 0 && r.right > 0 && r.top < window.innerHeight && r.left < window.innerWidth;
};

function revisarEspera(): void {
  if (document.readyState !== 'complete') return;
  for (const img of Array.from(document.images)) if (!img.complete && !enEspera.has(img) && seVe(img)) return;
  for (const { primera, pedir } of Array.from(enEspera.values())) if (!primera || primera.complete) pedir();
}

function escuchar(si: boolean): void {
  const cambiar = si ? 'addEventListener' : 'removeEventListener';
  // El `load` y el `error` de una foto no suben por el árbol: hay que escucharlos al bajar.
  document[cambiar]('load', revisarEspera, true);
  document[cambiar]('error', revisarEspera, true);
  window[cambiar]('load', revisarEspera);
}

/**
 * La segunda foto de una tarjeta, la que aparece al pasar el mouse: llama a
 * `pedir` cuando ya bajaron las que se ven y la primera de su tarjeta, o apenas
 * se pasa el mouse. En una pantalla táctil, nunca: ahí no se ve. `img` es el
 * `<img>` de la segunda foto, todavía sin `src`. Devuelve la función que deja de esperar.
 *
 *   useEffect(() => esperarSegundaFoto(ref.current!, () => setPedir(true)), []);
 */
export function esperarSegundaFoto(img: HTMLImageElement, pedir: () => void): () => void {
  if (!window.matchMedia('(hover: hover)').matches) return () => {};
  const tarjeta = img.closest('article') ?? img.closest('a') ?? img.parentElement;
  const primera = tarjeta?.querySelector('img') ?? null;
  const soltar = () => {
    tarjeta?.removeEventListener('pointerenter', yaMismo);
    if (enEspera.delete(img) && !enEspera.size) escuchar(false);
  };
  const yaMismo = () => {
    soltar();
    pedir();
  };
  tarjeta?.addEventListener('pointerenter', yaMismo);
  if (!enEspera.size) escuchar(true);
  enEspera.set(img, { primera: primera === img ? null : primera, pedir: yaMismo });
  // Con las fotos ya en la caché no hay ningún aviso más.
  queueMicrotask(revisarEspera);
  return soltar;
}
