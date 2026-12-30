// «Armá tu bloque» (`PageBlock::Canvas`), las reglas: qué se dibuja con lo que
// manda la API y dónde va cada pieza. Sin React ni imports de servidor: lo usan
// lib/content.ts (qué productos pedir), components/blocks/CanvasBlock.tsx (el
// dibujo) y los tests.
//
// El bloque es una grilla de 12 columnas con 1 a 8 slides; adentro, piezas:
// título, texto, botón, foto o video, productos y cuenta regresiva. Todo lo que
// llega se vuelve a mirar: un valor que no se entiende toma el de siempre, y una
// pieza vacía o de un tipo que esta tienda todavía no conoce se saltea. Nunca
// tira un error: el resto del bloque y de la página sigue.
import type { NormalizedBlock } from '@hermesecommerce/storefront';

export const TIPO_CANVAS = 'PageBlock::Canvas';

/** El bloque normalizado. `canvas` se lee siempre con `leerCanvas`. */
export type BloqueCanvas = Pick<NormalizedBlock, 'id' | 'order' | 'section' | 'span'> & {
  type: typeof TIPO_CANVAS;
  canvas?: unknown;
  /** El `id` al que baja un link `#<ancla>`. */
  ancla?: string | null;
};

/** El bloque como Canvas, o null si es de otro tipo. */
export const comoCanvas = (b: { type: string }): BloqueCanvas | null =>
  b.type === TIPO_CANVAS ? (b as unknown as BloqueCanvas) : null;

/** Las columnas de la grilla: fijas. */
export const COLUMNAS = 12;
const MAX_SLIDES = 8;
const MAX_PIEZAS = 20;

export type Alineacion = 'left' | 'center' | 'right';
type AlineacionVertical = 'top' | 'center' | 'bottom';
export type Efecto = 'rise' | 'side' | 'focus' | 'marquee' | 'pulse' | 'zoom';

/** Los efectos de cada tipo de pieza. Otro no se aplica. */
const EFECTOS: Record<ContenidoDePieza['tipo'], readonly Efecto[]> = {
  title: ['rise', 'side', 'focus', 'marquee'],
  text: ['rise', 'side', 'focus', 'marquee'],
  button: ['rise', 'pulse'],
  media: ['rise', 'focus', 'zoom'],
  products: ['rise'],
  countdown: ['rise', 'pulse'],
};

/** Los que no terminan solos. */
const SIN_FIN: readonly (Efecto | null)[] = ['marquee', 'pulse', 'zoom'];

/** Las esperas que se pueden elegir para un efecto, en ms. */
const DEMORAS: readonly unknown[] = [150, 300, 450];

/** Lugar y tamaño en la grilla, desde 1. */
export interface Caja {
  x: number;
  y: number;
  w: number;
  h: number;
}

/** Una foto o un video, con el archivo de compu y el de celular. */
export interface Medio {
  foto: string | null;
  fotoCelular: string | null;
  video: string | null;
  videoCelular: string | null;
}

export type ContenidoDePieza =
  | { tipo: 'title'; texto: string; tamano: 'xl' | 'l' | 'm' | 's'; nivel: 1 | 2 | 3; color: string | null }
  | { tipo: 'text'; texto: string; tamano: 'l' | 'm' | 's'; color: string | null }
  | {
      tipo: 'button';
      texto: string;
      href: string;
      nuevaPestana: boolean;
      estilo: 'primary' | 'secondary' | 'link';
      fondo: string | null;
      colorDelTexto: string | null;
      borde: string | null;
    }
  | {
      tipo: 'media';
      medio: Medio;
      alt: string | null;
      href: string | null;
      /** La foto entera, sin recortar para llenar su lugar. */
      entera: boolean;
      /** En celular: `auto`, la proporción del archivo. */
      proporcionCelular: 'auto' | 'portrait' | 'square' | 'landscape';
    }
  | {
      tipo: 'products';
      /** De dónde salen: una lista de SKUs o una categoría (su slug). */
      skus: string[];
      categoria: string | null;
      limite: number;
      columnas: number;
    }
  | {
      tipo: 'countdown';
      /** Hasta cuándo cuenta (epoch ms); null si ya terminó. */
      hasta: number | null;
      /** Las cifras de los días: reservan su lugar antes de que arranque el reloj. */
      cifras: number;
      alTerminar: string | null;
      color: string | null;
    };

export interface Pieza {
  id: string;
  caja: Caja;
  /** La capa: 1 es la de más abajo. */
  capa: number;
  alineacion: Alineacion;
  vertical: AlineacionVertical;
  efecto: Efecto | null;
  /** La espera del efecto, en ms. */
  demora: number;
  celular: { oculta: boolean; alineacion: Alineacion | null };
  contenido: ContenidoDePieza;
}

export interface FondoDeSlide {
  color: string | null;
  medio: Medio | null;
  velo: { color: string; opacidad: number } | null;
  entero: boolean;
  posicion: AlineacionVertical;
}

export interface Slide {
  id: string;
  fondo: FondoDeSlide | null;
  /** En el orden de lectura: el del celular y el de quien no ve la pantalla. */
  piezas: Pieza[];
}

export interface Canvas {
  filas: number;
  /** En px. En celular, 0: lo que midan las piezas. */
  alto: number;
  altoCelular: number;
  carrusel: {
    /** Cada cuántos segundos pasa solo; null, no pasa. */
    cada: number | null;
    flechas: boolean;
    puntos: boolean;
    fundido: boolean;
  };
  slides: Slide[];
}

type Objeto = Record<string, unknown>;

const esObjeto = (x: unknown): x is Objeto => typeof x === 'object' && x !== null && !Array.isArray(x);

/** Un entero dentro de [min, max]: uno pasado va al borde; lo que no es un número, al de siempre. */
function entre(valor: unknown, min: number, max: number, porDefecto: number): number {
  const n = typeof valor === 'number' ? Math.round(valor) : NaN;
  return Number.isFinite(n) ? Math.min(max, Math.max(min, n)) : porDefecto;
}

const uno = <T extends string>(valor: unknown, opciones: readonly T[], porDefecto: T): T =>
  opciones.includes(valor as T) ? (valor as T) : porDefecto;

function texto(valor: unknown, tope: number): string | null {
  if (typeof valor !== 'string') return null;
  const limpio = valor.replace(/\r\n?/g, '\n').trim();
  return limpio ? limpio.slice(0, tope) : null;
}

/** Los colores (también los de la paleta de la marca) llegan en hexa. */
const color = (valor: unknown): string | null =>
  typeof valor === 'string' && /^#(?:[0-9a-f]{6}|[0-9a-f]{8})$/i.test(valor) ? valor : null;

const url = (valor: unknown): string | null =>
  typeof valor === 'string' && /^https?:\/\/[^\s"'()\\]+$/.test(valor) ? valor : null;

/** Un link: nada de `javascript:`, tampoco partido con espacios o saltos (el navegador los ignora). */
function destino(valor: unknown): string | null {
  if (typeof valor !== 'string') return null;
  const href = valor.trim();
  return !href || /^(?:javascript|data|vbscript|file):/i.test(href.replace(/[\u0000-\u0020]+/g, '')) ? null : href;
}

function medioDe(o: Objeto): Medio | null {
  const medio = { foto: url(o.image), fotoCelular: url(o.image_mobile), video: url(o.video), videoCelular: url(o.video_mobile) };
  return Object.values(medio).some(Boolean) ? medio : null;
}

/** La caja adentro de la grilla: lo que se pasa del borde se corre y, si no entra, se achica. */
export function cajaEnLaGrilla(caja: { x?: unknown; y?: unknown; w?: unknown; h?: unknown }, filas: number): Caja {
  const w = entre(caja.w, 1, COLUMNAS, COLUMNAS);
  const h = entre(caja.h, 1, filas, 1);
  return { x: entre(caja.x, 1, COLUMNAS - w + 1, 1), y: entre(caja.y, 1, filas - h + 1, 1), w, h };
}

const UN_DIA = 86_400_000;

function contenidoDe(p: Objeto, ahora: number): ContenidoDePieza | null {
  switch (p.type) {
    case 'title': {
      const t = texto(p.text, 200);
      if (!t) return null;
      const nivel = entre(p.level, 1, 3, 2) as 1 | 2 | 3;
      return { tipo: 'title', texto: t, tamano: uno(p.size, ['xl', 'l', 'm', 's'], 'm'), nivel, color: color(p.color) };
    }
    case 'text': {
      const t = texto(p.text, 1000);
      return t ? { tipo: 'text', texto: t, tamano: uno(p.size, ['l', 'm', 's'], 'm'), color: color(p.color) } : null;
    }
    case 'button': {
      const t = texto(p.label, 80);
      const href = destino(p.href);
      if (!t || !href) return null;
      return {
        tipo: 'button',
        texto: t,
        href,
        nuevaPestana: p.new_tab === true,
        estilo: uno(p.style, ['primary', 'secondary', 'link'], 'primary'),
        fondo: color(p.background_color),
        colorDelTexto: color(p.text_color),
        borde: color(p.border_color),
      };
    }
    case 'media': {
      const medio = medioDe(p);
      if (!medio) return null;
      return {
        tipo: 'media',
        medio,
        alt: texto(p.alt, 300),
        href: destino(p.href),
        entera: p.fit === 'contain',
        proporcionCelular: uno(p.ratio_mobile, ['auto', 'portrait', 'square', 'landscape'], 'auto'),
      };
    }
    case 'products': {
      const deCategoria = p.source === 'category';
      const categoria = deCategoria ? texto(p.category_slug, 300) : null;
      const skus = deCategoria || !Array.isArray(p.skus) ? [] : p.skus.map((s) => texto(s, 200)).filter((s) => s !== null);
      if (!categoria && !skus.length) return null;
      return {
        tipo: 'products',
        skus: [...new Set(skus)],
        categoria,
        limite: entre(p.limit, 2, 24, 8),
        columnas: entre(p.columns, 2, 6, 4),
      };
    }
    case 'countdown': {
      const fin = typeof p.ends_at === 'string' ? Date.parse(p.ends_at) : NaN;
      const hasta = Number.isNaN(fin) || fin <= ahora ? null : fin;
      const alTerminar = texto(p.text_after, 200);
      if (hasta === null && !alTerminar) return null;
      const cifras = hasta === null ? 2 : Math.max(2, String(Math.floor((hasta - ahora) / UN_DIA)).length);
      return { tipo: 'countdown', hasta, cifras, alTerminar, color: color(p.color) };
    }
    default:
      return null; // un tipo que esta tienda todavía no conoce
  }
}

function piezaDe(p: Objeto, indice: number, filas: number, ahora: number): Pieza | null {
  const contenido = contenidoDe(p, ahora);
  if (!contenido) return null;
  const celular = esObjeto(p.mobile) ? p.mobile : {};
  const efecto = EFECTOS[contenido.tipo].find((e) => e === p.effect) ?? null;
  return {
    id: typeof p.id === 'string' && /^[\w-]{1,40}$/.test(p.id) ? p.id : `p${indice + 1}`,
    caja: cajaEnLaGrilla(p, filas),
    capa: indice + 1,
    alineacion: uno(p.align, ['left', 'center', 'right'], 'left'),
    vertical: uno(p.valign, ['top', 'center', 'bottom'], 'top'),
    efecto,
    demora: efecto && DEMORAS.includes(p.delay) ? (p.delay as number) : 0,
    celular: {
      oculta: celular.hidden === true,
      alineacion: (['left', 'center', 'right'] as const).find((a) => a === celular.align) ?? null,
    },
    contenido,
  };
}

function fondoDe(f: unknown): FondoDeSlide | null {
  if (!esObjeto(f)) return null;
  const medio = medioDe(f);
  const liso = color(f.color);
  if (!medio && !liso) return null;
  const opacidad = entre(f.overlay_opacity, 0, 90, 0);
  return {
    color: liso,
    medio,
    velo: medio && opacidad > 0 ? { color: color(f.overlay_color) ?? '#000000', opacidad: opacidad / 100 } : null,
    entero: f.fit === 'contain',
    posicion: uno(f.position, ['top', 'center', 'bottom'], 'center'),
  };
}

const numero = (v: unknown): number | null => (typeof v === 'number' && Number.isFinite(v) ? v : null);

/**
 * El orden de lectura: el del celular (`mobile.order`) y, sin él, el lugar en la
 * grilla, de arriba abajo y de izquierda a derecha. Cada pieza conserva su
 * índice original, que es su capa.
 */
function enOrdenDeLectura(piezas: Objeto[]): { pieza: Objeto; indice: number }[] {
  return piezas
    .map((pieza, indice) => ({ pieza, indice }))
    .sort((a, b) => (numero(a.pieza.y) ?? 0) - (numero(b.pieza.y) ?? 0) || (numero(a.pieza.x) ?? 0) - (numero(b.pieza.x) ?? 0))
    .map((p, lugar) => ({ ...p, orden: numero(esObjeto(p.pieza.mobile) ? p.pieza.mobile.order : null) ?? lugar }))
    .sort((a, b) => a.orden - b.orden);
}

/** El bloque listo para dibujar, o null si no queda nada para mostrar. */
export function leerCanvas(crudo: unknown, ahora: number = Date.now()): Canvas | null {
  if (!esObjeto(crudo) || !Array.isArray(crudo.slides)) return null;
  const filas = entre(crudo.rows, 2, 16, 6);
  const slides = crudo.slides.slice(0, MAX_SLIDES).flatMap((s: unknown, i): Slide[] => {
    if (!esObjeto(s)) return [];
    const crudas = Array.isArray(s.pieces) ? s.pieces.filter(esObjeto).slice(0, MAX_PIEZAS) : [];
    const piezas = enOrdenDeLectura(crudas)
      .map(({ pieza, indice }) => piezaDe(pieza, indice, filas, ahora))
      .filter((p) => p !== null);
    const fondo = fondoDe(s.background);
    if (!piezas.length && !fondo) return [];
    return [{ id: typeof s.id === 'string' && s.id ? s.id : `s${i + 1}`, fondo, piezas }];
  });
  if (!slides.length) return null;
  const c = esObjeto(crudo.carousel) ? crudo.carousel : {};
  const cada = entre(c.autoplay, 0, 15, 0);
  return {
    filas,
    alto: entre(crudo.min_height, 200, 1000, 480),
    altoCelular: entre(crudo.min_height_mobile, 0, 900, 0),
    carrusel: {
      cada: cada > 0 ? Math.max(3, cada) : null,
      flechas: c.arrows !== false,
      puntos: c.dots !== false,
      fundido: c.transition === 'fade',
    },
    slides,
  };
}

/**
 * Los productos que piden los Canvas de una página: los SKUs elegidos a mano y,
 * de cada categoría, cuántos (el tope más alto entre las piezas que la usan).
 */
export function productosDeLosCanvas(bloques: readonly { type: string }[]): { skus: string[]; categorias: Map<string, number> } {
  const skus = new Set<string>();
  const categorias = new Map<string, number>();
  for (const bloque of bloques) {
    for (const slide of leerCanvas(comoCanvas(bloque)?.canvas)?.slides ?? []) {
      for (const { contenido: c } of slide.piezas) {
        if (c.tipo !== 'products') continue;
        c.skus.forEach((s) => skus.add(s));
        if (c.categoria) categorias.set(c.categoria, Math.max(c.limite, categorias.get(c.categoria) ?? 0));
      }
    }
  }
  return { skus: [...skus], categorias };
}

/** El `id` del ancla (`ofertas` en `#ofertas`), o null si no es uno que sirva. */
export function anclaDe(valor: unknown): string | null {
  const ancla = typeof valor === 'string' ? valor.trim().replace(/^#/, '') : '';
  return ancla.length <= 50 && /^[a-z][a-z0-9]*(?:-[a-z0-9]+)*$/.test(ancla) ? ancla : null;
}

const conVideo = (medio: Medio | null | undefined): boolean => Boolean(medio?.video ?? medio?.videoCelular);

/** ¿Hay algo que se mueva sin parar (un efecto o un video)? El bloque lleva el botón para frenarlo. */
export const seMueveSinParar = (canvas: Canvas): boolean =>
  canvas.slides.some(
    (s) =>
      conVideo(s.fondo?.medio) ||
      s.piezas.some((p) => SIN_FIN.includes(p.efecto) || (p.contenido.tipo === 'media' && conVideo(p.contenido.medio))),
  );

/** ¿Todos los slides tienen foto o video de fondo? */
export const conFotoDeFondo = (canvas: Canvas): boolean => canvas.slides.every((s) => s.fondo?.medio);

/**
 * En qué pantalla va el video cuando la otra tiene su foto: con una foto de compu
 * y un video de celular, cada uno en la suya. `null`: en las dos, o no hay.
 */
export function videoSoloEn({ foto, fotoCelular, video, videoCelular }: Medio): 'compu' | 'celular' | null {
  if (foto && videoCelular && !video) return 'celular';
  if (fotoCelular && video && !foto && !videoCelular) return 'compu';
  return null;
}

/**
 * La pieza con la primera foto que se ve de un slide, la que puede cargar con
 * prioridad. `null`, la del fondo. Una que en celular no está no cuenta: se
 * bajaría sin verse.
 */
export function primeraFoto(slide: Slide): string | null | undefined {
  if (slide.fondo?.medio) return null;
  return slide.piezas.find((p) => p.contenido.tipo === 'media' && !p.celular.oculta)?.id;
}

/**
 * Hacia dónde se estira un botón que no entra en su pieza: según su alineación,
 * salvo cerca de un costado, donde quedaría cortado. `null`, hacia la derecha.
 */
export function haciaDondeCrece({ caja, alineacion }: Pick<Pieza, 'caja' | 'alineacion'>): 'center' | 'end' | null {
  if (caja.x + caja.w - 1 > COLUMNAS - 3) return 'end';
  if (alineacion === 'left' || caja.x <= 3) return null;
  return alineacion === 'right' ? 'end' : 'center';
}

/**
 * El texto que corre, repetido hasta llenar la pantalla más ancha: `veces` por
 * mitad (van dos mitades iguales, así la vuelta no se nota) y lo que tarda, para
 * que uno corto y uno largo vayan a la misma velocidad.
 */
export function textoQueCorre(largo: number, pxPorLetra: number): { veces: number; segundos: number } {
  const px = Math.max(1, largo + 4) * pxPorLetra;
  const veces = Math.min(60, Math.max(1, Math.ceil(2600 / px)));
  return { veces, segundos: Math.max(10, Math.round((veces * px) / 70)) };
}
