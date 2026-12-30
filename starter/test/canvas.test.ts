import { describe, expect, it } from 'vitest';
import {
  anclaDe,
  cajaEnLaGrilla,
  conFotoDeFondo,
  haciaDondeCrece,
  leerCanvas,
  primeraFoto,
  productosDeLosCanvas,
  seMueveSinParar,
  textoQueCorre,
  videoSoloEn,
} from '../lib/canvas';
import { bloque, boton, canvas, CDN, cuenta, deCategoria, foto, productos, titulo } from './fixtures/canvas';

/** La primera pieza de un bloque con una sola, después de leerlo. */
const leida = (pieza: Record<string, unknown>, ahora?: number) => leerCanvas(canvas([[pieza]]), ahora)?.slides[0]?.piezas[0];

describe('leerCanvas: datos raros', () => {
  it('lo que no es un bloque no se dibuja ni tira un error', () => {
    for (const raro of [null, undefined, '', 3, [], {}, { slides: 'x' }, { slides: [] }, { slides: [null, 4, [], {}, { pieces: 'x' }] }])
      expect(leerCanvas(raro)).toBeNull();
  });

  it('una pieza de un tipo desconocido se saltea y el resto sigue', () => {
    const c = leerCanvas(canvas([[{ ...titulo, id: 'z', type: 'holograma' }, null, 'x', titulo]]));
    expect(c?.slides[0].piezas.map((p) => p.id)).toEqual(['t']);
  });

  it('una pieza sin nada para mostrar no sale', () => {
    for (const vacia of [
      { ...titulo, text: '  ' },
      { ...boton, href: '' },
      { ...boton, label: null },
      { ...foto, image: null },
      { ...productos, skus: [] },
      { ...productos, skus: null },
      { ...deCategoria, category_slug: null },
      { ...cuenta, ends_at: null, text_after: null },
      { ...cuenta, ends_at: 'mañana', text_after: '' },
    ])
      expect(leida(vacia), JSON.stringify(vacia)).toBeUndefined();
  });

  it('un slide vacío no sale; uno con sólo el fondo, sí', () => {
    const c = canvas([], { slides: [{ pieces: [] }, { background: { color: '#112233' }, pieces: [] }] });
    expect(leerCanvas(c)?.slides).toHaveLength(1);
  });

  it('los números fuera de rango van al borde y los que no son números, al de siempre', () => {
    const c = leerCanvas(canvas([[titulo]], { rows: 99, min_height: 5, min_height_mobile: 9999, carousel: { autoplay: 1 } }));
    expect(c).toMatchObject({ filas: 16, alto: 200, altoCelular: 900, carrusel: { cada: 3, flechas: true, puntos: true, fundido: false } });
    expect(leerCanvas(canvas([[titulo]], { rows: 'x', min_height: null, carousel: null }))).toMatchObject({ filas: 6, alto: 480, carrusel: { cada: null } });
  });

  it('como mucho 8 slides de 20 piezas', () => {
    const c = leerCanvas(canvas(Array.from({ length: 12 }, () => Array.from({ length: 30 }, () => titulo))));
    expect(c?.slides).toHaveLength(8);
    expect(c?.slides[0].piezas).toHaveLength(20);
  });

  it('un link con javascript: no sale, tampoco disfrazado', () => {
    for (const href of ['javascript:alert(1)', ' JaVa\nScript:alert(1)', 'data:text/html,x', '\u0001javascript:x'])
      expect(leida({ ...boton, href }), JSON.stringify(href)).toBeUndefined();
  });

  it('una URL o un color que no sirven se descartan', () => {
    expect(leida({ ...foto, image: 'https://x.test/a b.jpg' })).toBeUndefined();
    expect(leida({ ...foto, image: 'foto.jpg' })).toBeUndefined();
    expect(leida({ ...titulo, color: 'red;}body{display:none' })?.contenido).toMatchObject({ color: null });
    expect(leida({ ...titulo, color: '#AABBCC' })?.contenido).toMatchObject({ color: '#AABBCC' });
  });

  it('un id raro se reemplaza y un efecto que no es de ese tipo no se aplica', () => {
    expect(leida({ ...titulo, id: '"]' })?.id).toBe('p1');
    expect(leida({ ...titulo, effect: 'zoom' })?.efecto).toBeNull();
    expect(leida({ ...titulo, effect: 'marquee', delay: 300 })).toMatchObject({ efecto: 'marquee', demora: 300 });
    expect(leida({ ...titulo, effect: 'rise', delay: 9000 })?.demora).toBe(0);
  });
});

describe('leerCanvas: lugar y orden', () => {
  it('una caja que se sale vuelve a la grilla', () => {
    expect(cajaEnLaGrilla({ x: 11, y: 6, w: 5, h: 4 }, 6)).toEqual({ x: 8, y: 3, w: 5, h: 4 });
    expect(cajaEnLaGrilla({ x: 'a', y: null, w: undefined, h: NaN }, 6)).toEqual({ x: 1, y: 1, w: 12, h: 1 });
  });

  it('se leen en el orden del celular y, sin él, por su lugar; la capa es la del editor', () => {
    const p = (id: string, x: number, y: number, order: number | null = null) => ({ ...titulo, id, x, y, w: 1, h: 1, mobile: { order } });
    const ids = (...piezas: unknown[]) => leerCanvas(canvas([piezas]))?.slides[0].piezas.map((q) => `${q.id}${q.capa}`);
    expect(ids(p('c', 1, 3), p('b', 5, 1), p('a', 1, 1))).toEqual(['a3', 'b2', 'c1']);
    expect(ids(p('a', 1, 1, 2), p('b', 5, 1, 0), p('c', 1, 3, 1))).toEqual(['b2', 'c3', 'a1']);
  });

  it('un botón que no entra se estira para su lado y, cerca de un costado, hacia adentro', () => {
    const crece = (x: number, alineacion: 'left' | 'center' | 'right') => haciaDondeCrece({ caja: { x, y: 1, w: 1, h: 1 }, alineacion });
    expect([crece(6, 'left'), crece(6, 'center'), crece(6, 'right')]).toEqual([null, 'center', 'end']);
    expect([crece(1, 'right'), crece(12, 'left')]).toEqual([null, 'end']);
  });

  it('el texto que corre llena la pantalla y va siempre a la misma velocidad', () => {
    const corto = textoQueCorre(5, 13);
    const largo = textoQueCorre(200, 13);
    expect(corto.veces * 9 * 13).toBeGreaterThanOrEqual(2600);
    expect(largo.veces).toBe(1);
    expect(Math.abs(corto.segundos - largo.segundos)).toBeLessThanOrEqual(2);
  });
});

describe('fotos, videos y fondo', () => {
  it('la primera foto es la del fondo o la primera pieza con foto que se ve en celular', () => {
    const primera = (pieces: unknown[], background: unknown = null) =>
      primeraFoto(leerCanvas(canvas([], { slides: [{ background, pieces }] }))!.slides[0]);
    expect(primera([titulo, foto])).toBe('f');
    expect(primera([titulo])).toBeUndefined();
    expect(primera([{ ...foto, id: 'g', mobile: { hidden: true } }, { ...foto, y: 3, h: 1 }])).toBe('f');
    expect(primera([foto], { image: `${CDN}/fondo.jpg` })).toBeNull();
  });

  it('la foto de una pantalla y el video de la otra, cada uno en la suya', () => {
    const nada = { foto: null, fotoCelular: null, video: null, videoCelular: null };
    expect(videoSoloEn({ ...nada, foto: 'f', videoCelular: 'v' })).toBe('celular');
    expect(videoSoloEn({ ...nada, fotoCelular: 'f', video: 'v' })).toBe('compu');
    expect(videoSoloEn({ ...nada, foto: 'f', video: 'v' })).toBeNull();
  });

  it('el velo va sólo sobre una foto o un video', () => {
    const fondo = (background: unknown) => leerCanvas(canvas([], { slides: [{ background, pieces: [titulo] }] }))?.slides[0].fondo;
    expect(fondo({ color: '#ffffff', overlay_opacity: 40 })).toMatchObject({ velo: null });
    expect(fondo({ image: `${CDN}/x.jpg`, overlay_opacity: 40 })).toMatchObject({ velo: { color: '#000000', opacidad: 0.4 } });
    expect(fondo({ overlay_opacity: 40 })).toBeNull();
  });

  it('tiene foto de fondo sólo si la tienen todos sus slides', () => {
    const con = { background: { video: `${CDN}/v.mp4` }, pieces: [titulo] };
    expect(conFotoDeFondo(leerCanvas(canvas([], { slides: [con, con] }))!)).toBe(true);
    expect(conFotoDeFondo(leerCanvas(canvas([], { slides: [con, { background: { color: '#ffffff' }, pieces: [] }] }))!)).toBe(false);
  });
});

describe('seMueveSinParar', () => {
  const mueve = (pieza: Record<string, unknown>, background: unknown = null) =>
    seMueveSinParar(leerCanvas(canvas([], { slides: [{ background, pieces: [titulo] }, { background: null, pieces: [pieza] }] }))!);
  it('un video cuenta, sea una pieza o el fondo, de compu o de celular', () => {
    const video = `${CDN}/v.mp4`;
    expect(mueve({ ...foto, image: null, video })).toBe(true);
    expect(mueve({ ...foto, video_mobile: video })).toBe(true);
    expect(mueve(titulo, { video })).toBe(true);
    expect(mueve(titulo, { image: `${CDN}/f.jpg`, video_mobile: video })).toBe(true);
  });
  it('un efecto que no termina, también; una foto o un efecto de entrada, no', () => {
    expect(mueve({ ...titulo, effect: 'marquee' })).toBe(true);
    expect(mueve({ ...foto, effect: 'rise' }, { image: `${CDN}/f.jpg` })).toBe(false);
  });
});

describe('cuenta regresiva', () => {
  const ahora = Date.parse('2026-12-26T12:00:00Z');
  it('viva, con las cifras de los días; terminada, sólo el texto de después', () => {
    expect(leida({ ...cuenta, ends_at: '2027-05-26T12:00:00Z' }, ahora)?.contenido).toMatchObject({ cifras: 3, hasta: Date.parse('2027-05-26T12:00:00Z') });
    const terminada = { ...cuenta, ends_at: '2026-12-26T11:00:00Z' };
    expect(leida(terminada, ahora)?.contenido).toMatchObject({ hasta: null, alTerminar: 'Ya terminó' });
    expect(leida({ ...terminada, text_after: null }, ahora)).toBeUndefined();
  });
});

describe('productosDeLosCanvas', () => {
  it('junta los SKUs y las categorías de todos los bloques, sin repetir', () => {
    const bloques = [
      bloque(canvas([[productos, deCategoria], [{ ...deCategoria, limit: 12 }]])),
      bloque(canvas([[{ ...productos, skus: ['B', ' C ', '', 4] }]])),
      { type: 'PageBlock::Banner', canvas: canvas([[productos]]) },
      bloque('roto'),
    ];
    const { skus, categorias } = productosDeLosCanvas(bloques);
    expect(skus).toEqual(['A', 'B', 'C']);
    expect([...categorias]).toEqual([['abrigos', 12]]);
  });
});

describe('anclaDe', () => {
  it('sólo un id que sirva', () => {
    expect(anclaDe('ofertas-de-invierno')).toBe('ofertas-de-invierno');
    expect(anclaDe(' #ofertas ')).toBe('ofertas');
    for (const raro of [null, 3, '', '1a', 'con espacio', '"><script>', 'a'.repeat(51)]) expect(anclaDe(raro)).toBeNull();
  });
});
