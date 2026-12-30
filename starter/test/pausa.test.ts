import { afterEach, describe, expect, it, vi } from 'vitest';

// Los efectos, en el momento, y el <video> que diga cada prueba: sin un navegador.
const actual = vi.hoisted(() => ({ video: null as unknown }));
vi.mock('react', async (original) => ({
  ...(await original<typeof import('react')>()),
  useEffect: (efecto: () => void) => void efecto(),
  useRef: () => ({ current: actual.video }),
  useState: (inicial: unknown) => [inicial, () => {}],
}));

import { LazyVideo } from '../components/blocks/LazyVideo';
import { frenar } from '../components/blocks/canvas/efectos';

/** Un <video> de mentira que anota lo que le piden. */
const unVideo = ({ conArchivo = true, frenado = false } = {}) => {
  const pasos: string[] = [];
  return {
    pasos,
    preload: 'none',
    controls: false,
    querySelector: () => (conArchivo ? {} : null),
    closest: () => (frenado ? {} : null),
    load: () => pasos.push('load'),
    pause: () => pasos.push('pause'),
    // Un navegador puede negarse a reproducir: no tiene que romper nada.
    play: () => (pasos.push('play'), Promise.reject(new Error('no'))),
  };
};

describe('frenar', () => {
  it('marca el bloque y pausa sus videos; al seguir, los reproduce', () => {
    const videos = [unVideo(), unVideo()];
    const marcas: unknown[] = [];
    const bloque = { toggleAttribute: (...m: unknown[]) => marcas.push(m), querySelectorAll: () => videos } as unknown as Element;
    frenar(bloque, true);
    frenar(bloque, false);
    expect(marcas).toEqual([['data-quieto', true], ['data-quieto', false]]);
    expect(videos.map((v) => v.pasos)).toEqual([['pause', 'play'], ['pause', 'play']]);
  });

  it('al seguir, no arranca un video que todavía no se acercó a la pantalla', () => {
    const video = unVideo({ conArchivo: false });
    frenar({ toggleAttribute: () => {}, querySelectorAll: () => [video] } as unknown as Element, false);
    expect(video.pasos).toEqual([]);
  });
});

describe('LazyVideo', () => {
  afterEach(() => vi.unstubAllGlobals());
  const cargar = (video: ReturnType<typeof unVideo>, { menosMovimiento = false, fondo = false } = {}) => {
    vi.stubGlobal('window', { matchMedia: () => ({ matches: menosMovimiento }) });
    actual.video = video;
    LazyVideo({ src: 'v.mp4', eager: true, fondo });
    return { pasos: video.pasos, preload: video.preload, controls: video.controls };
  };

  it('arranca solo', () => {
    expect(cargar(unVideo())).toEqual({ pasos: ['load', 'play'], preload: 'none', controls: false });
  });

  it('en un bloque frenado no arranca: muestra el primer cuadro', () => {
    expect(cargar(unVideo({ frenado: true }))).toEqual({ pasos: ['load'], preload: 'auto', controls: false });
  });

  it('con menos movimiento queda con controles o, de fondo, quieto', () => {
    expect(cargar(unVideo(), { menosMovimiento: true })).toEqual({ pasos: ['load'], preload: 'none', controls: true });
    expect(cargar(unVideo(), { menosMovimiento: true, fondo: true })).toEqual({ pasos: ['load'], preload: 'auto', controls: false });
  });
});
