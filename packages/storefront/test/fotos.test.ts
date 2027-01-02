// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { esperarSegundaFoto, fotoOriginal, fotoProps, fotoSrc, fotoSrcSet, respaldarFotos, TAMANOS_DE_FOTO, type UsoDeFoto } from '../src/fotos';

const HOST = 'https://mimarca.powcdn.com';
const FOTO = `${HOST}/uploads/remera_1.jpg`;
const url = (ancho: number, calidad: number, ruta = '/uploads/remera_1.jpg') =>
  `${HOST}/cdn-cgi/image/width=${ancho},quality=${calidad},format=auto${ruta}`;
const anchos = (srcSet = '') => [...srcSet.matchAll(/width=(\d+),quality=\d+,format=auto\S* (\d+)w/g)].map((m) => (m[1] === m[2] ? Number(m[1]) : NaN));
/** Cualquier cosa que llegue sin pasar por TypeScript. */
const raro = (v: unknown) => v as UsoDeFoto;

describe('los tamaños son una lista cerrada', () => {
  it('los de cada uso', () => {
    expect(TAMANOS_DE_FOTO).toEqual({
      miniatura: { anchos: [128, 256, 360, 480], calidad: 78, unico: 256 },
      tarjeta: { anchos: [360, 480, 664], calidad: 78, unico: 664 },
      ficha: { anchos: [880, 1080, 1440], calidad: 85, unico: 1080 },
      banner: { anchos: [768, 1080, 1440, 2000, 2880], calidad: 85, unico: 1440 },
    });
    for (const { anchos: a, unico } of Object.values(TAMANOS_DE_FOTO)) expect(a).toContain(unico);
  });

  it('nadie los puede cambiar', () => {
    const t = TAMANOS_DE_FOTO as unknown as Record<string, { anchos: number[]; calidad: number }>;
    expect(() => t.tarjeta.anchos.push(999)).toThrow();
    expect(() => (t.tarjeta.calidad = 100)).toThrow();
    expect(() => (t.nuevo = { anchos: [999], calidad: 1 })).toThrow();
  });

  it('un uso que no existe cae en el más parecido, nunca en un ancho libre', () => {
    const como = (uso: unknown) => Object.keys(TAMANOS_DE_FOTO).find((u) => fotoSrcSet(FOTO, u as UsoDeFoto) === fotoSrcSet(FOTO, raro(uso)));
    expect([100, 480, 500, '700', 1441, 9999].map(como)).toEqual(['miniatura', 'miniatura', 'tarjeta', 'ficha', 'banner', 'banner']);
    expect(['thumbnail', 'Hero', 'galería', 'card', 'width=999'].map(como)).toEqual(['miniatura', 'banner', 'ficha', 'tarjeta', 'tarjeta']);
    expect([undefined, null, '', -5, NaN, {}, 'toString', '__proto__'].map(como)).toEqual(Array(8).fill('tarjeta'));
  });
});

describe('fotoSrcSet, fotoSrc y fotoProps', () => {
  it('el srcSet de cada uso, con el ancho verdadero de cada archivo', () => {
    expect(fotoSrcSet(FOTO, 'tarjeta')).toBe(`${url(360, 78)} 360w, ${url(480, 78)} 480w, ${url(664, 78)} 664w`);
    for (const uso of Object.keys(TAMANOS_DE_FOTO) as UsoDeFoto[]) expect(anchos(fotoSrcSet(FOTO, uso))).toEqual(TAMANOS_DE_FOTO[uso].anchos);
  });

  it('fotoProps: todo lo del <img>', () => {
    expect(fotoProps(FOTO, 'miniatura', '80px')).toEqual({ src: url(256, 78), srcSet: fotoSrcSet(FOTO, 'miniatura'), sizes: '80px' });
    expect(fotoProps('/logo.svg', 'miniatura', '80px')).toEqual({ src: '/logo.svg' });
  });

  it('un archivo chico no se pide más grande de lo que es', () => {
    expect(anchos(fotoSrcSet(FOTO, 'banner', 750))).toEqual([768]);
    expect(anchos(fotoSrcSet(FOTO, 'banner', 1440))).toEqual([768, 1080, 1440]);
    expect(anchos(fotoSrcSet(FOTO, 'banner', 1441))).toEqual([768, 1080, 1440, 2000]);
    expect(anchos(fotoSrcSet(FOTO, 'banner', 9000))).toHaveLength(5);
    for (const nada of [0, NaN, -1, null, undefined]) expect(anchos(fotoSrcSet(FOTO, 'banner', nada))).toHaveLength(5);
    expect(fotoSrc(FOTO, 'banner', 750)).toBe(url(768, 85));
    expect(fotoSrc(FOTO, 'banner', 9000)).toBe(url(1440, 85));
  });

  it('sin la query: sería otra foto facturada', () => {
    expect(fotoSrc(`${FOTO}?v=2#x`, 'miniatura')).toBe(url(256, 78));
  });

  it('el nombre con espacios, acentos o comas no rompe el srcSet', () => {
    const s = fotoSrcSet(`${HOST}/uploads/remera ñ, azul.JPG`, 'tarjeta')!;
    expect(s.split(/\s+/)).toHaveLength(6);
    expect(s).toContain('/uploads/remera%20%C3%B1,%20azul.JPG 360w');
  });

  it('lo que no es una foto del CDN vuelve tal cual', () => {
    for (const src of [
      'https://ejemplo.test/a.jpg',
      'https://a.powcdn.com.evil.com/a.jpg',
      'https://xpowcdn.com/a.jpg',
      'https://powcdn.com/a.jpg',
      'https://evil.com/a.powcdn.com/a.jpg',
      'https://a.powcdn.com@evil.com/a.jpg',
      'https://x:y@a.powcdn.com/a.jpg',
      'https://a.powcdn.com:8443/a.jpg',
      'http://a.powcdn.com/a.jpg',
      'https://a.powcdn.com//evil.com/a.jpg',
      'https://a.powcdn.com/https://evil.com/a.jpg',
      `${HOST}/uploads/logo.svg`,
      `${HOST}/uploads/anim.GIF`,
      `${HOST}/uploads/video.mp4`,
      url(360, 78),
      `${HOST}/cdn-cgi/media/mode=frame/a.jpg`,
      '//a.powcdn.com/a.jpg',
      '/local.jpg',
      'data:image/png;base64,AAAA',
      'no es una url',
      '',
    ]) {
      expect(fotoSrc(src, 'tarjeta')).toBe(src);
      expect(fotoSrcSet(src, 'tarjeta')).toBeUndefined();
    }
    expect([fotoSrc(null, 'tarjeta'), fotoSrc(undefined, 'tarjeta')]).toEqual([null, undefined]);
    expect([fotoSrcSet(null, 'tarjeta'), fotoSrcSet(undefined, 'tarjeta')]).toEqual([undefined, undefined]);
  });

  it('fotoOriginal: el archivo de una foto achicada', () => {
    expect(fotoOriginal(url(360, 78))).toBe(FOTO);
    expect(fotoOriginal(FOTO)).toBe(FOTO);
    expect(fotoOriginal('/local.jpg')).toBe('/local.jpg');
    const ajena = 'https://evil.com/cdn-cgi/image/width=1/a.jpg';
    expect(fotoOriginal(ajena)).toBe(ajena);
  });
});

describe('respaldarFotos: si el CDN no puede, la original', () => {
  const CELULAR = `${HOST}/uploads/celular.jpg`;
  let dejar = () => {};
  afterEach(() => {
    dejar();
    document.body.innerHTML = '';
  });

  /** jsdom no baja fotos: se le dice qué eligió y cómo le fue. */
  const poner = (html: string, { src, fallo = false }: { src: string; fallo?: boolean }) => {
    document.body.insertAdjacentHTML('beforeend', html);
    const img = Array.from(document.images).at(-1)!;
    Object.defineProperties(img, {
      currentSrc: { get: () => (img.hasAttribute('srcset') ? src : img.src) },
      complete: { value: fallo },
      naturalWidth: { value: 0 },
    });
    return img;
  };
  const html = (src: string, uso: UsoDeFoto) => `<img alt="Remera" srcset="${fotoSrcSet(src, uso)}" sizes="50vw" src="${fotoSrc(src, uso)}">`;

  it('una que falla, aunque se haya agregado después', () => {
    dejar = respaldarFotos();
    const img = poner(html(FOTO, 'tarjeta'), { src: url(480, 78) });
    img.dispatchEvent(new Event('error'));
    expect([img.src, img.hasAttribute('srcset'), img.hasAttribute('sizes'), img.alt]).toEqual([FOTO, false, false, 'Remera']);
  });

  it('las que fallaron antes de que cargara el JavaScript; las que están bajando no se tocan', () => {
    const rota = poner(html(FOTO, 'tarjeta'), { src: url(480, 78), fallo: true });
    const bajando = poner(html(FOTO, 'tarjeta'), { src: url(480, 78) });
    dejar = respaldarFotos();
    expect(rota.src).toBe(FOTO);
    expect(bajando.hasAttribute('srcset')).toBe(true);
  });

  it('con una foto para cada pantalla, cada una vuelve a la suya', () => {
    dejar = respaldarFotos();
    const img = poner(
      `<picture><source media="(max-width: 767px)" srcset="${fotoSrcSet(CELULAR, 'banner')}" sizes="100vw">${html(FOTO, 'banner')}</picture>`,
      { src: url(1080, 85) },
    );
    img.dispatchEvent(new Event('error'));
    const source = document.querySelector('source')!;
    expect([source.srcset, source.media, source.hasAttribute('sizes'), img.src]).toEqual([CELULAR, '(max-width: 767px)', false, FOTO]);
  });

  it('si la original tampoco carga, no insiste; y a las de otro sitio no las toca', () => {
    dejar = respaldarFotos();
    for (const src of [FOTO, 'https://ejemplo.test/a.jpg']) {
      const img = poner(`<img src="${src}">`, { src });
      const antes = img.outerHTML;
      img.dispatchEvent(new Event('error'));
      expect(img.outerHTML).toBe(antes);
    }
  });
});

describe('esperarSegundaFoto', () => {
  const soltar: (() => void)[] = [];
  /** Una tarjeta con su primera foto (bajando) y el lugar de la segunda. */
  const tarjeta = (arriba = 0) => {
    document.body.insertAdjacentHTML('beforeend', '<article><a><img><img></a></article>');
    const article = document.body.lastElementChild as HTMLElement;
    const [primera, segunda] = Array.from(article.querySelectorAll('img'));
    Object.defineProperty(primera, 'complete', { value: false, configurable: true });
    primera.getBoundingClientRect = () => ({ width: 10, height: 10, top: arriba, bottom: arriba + 10, left: 0, right: 10 }) as DOMRect;
    const pedir = vi.fn();
    soltar.push(esperarSegundaFoto(segunda, pedir));
    const baja = (aviso = 'load') => {
      Object.defineProperty(primera, 'complete', { value: true, configurable: true });
      primera.dispatchEvent(new Event(aviso));
    };
    return { article, pedir, baja, soltar: soltar.at(-1)! };
  };
  const conMouse = (si: boolean) => vi.stubGlobal('matchMedia', (q: string) => ({ matches: q === '(hover: hover)' && si }));

  beforeEach(() => conMouse(true));
  afterEach(() => {
    for (const s of soltar.splice(0)) s();
    document.body.innerHTML = '';
    vi.unstubAllGlobals();
  });

  it('espera a todas las que se ven, también a la que falla', async () => {
    const [a, b] = [tarjeta(), tarjeta(20)];
    a.baja();
    await Promise.resolve();
    expect(a.pedir).not.toHaveBeenCalled();
    b.baja('error');
    expect(a.pedir).toHaveBeenCalledTimes(1);
    expect(b.pedir).toHaveBeenCalledTimes(1);
  });

  it('una más abajo no frena a las demás, y espera a la primera de su tarjeta', () => {
    const [a, lejos] = [tarjeta(), tarjeta(5000)];
    a.baja();
    expect(a.pedir).toHaveBeenCalledTimes(1);
    expect(lejos.pedir).not.toHaveBeenCalled();
    lejos.baja();
    expect(lejos.pedir).toHaveBeenCalledTimes(1);
  });

  it('al pasar el mouse la pide ya, una sola vez', () => {
    const a = tarjeta();
    a.article.dispatchEvent(new Event('pointerenter'));
    a.article.dispatchEvent(new Event('pointerenter'));
    a.baja();
    expect(a.pedir).toHaveBeenCalledTimes(1);
  });

  it('en una pantalla táctil, nunca', () => {
    conMouse(false);
    const a = tarjeta();
    a.article.dispatchEvent(new Event('pointerenter'));
    a.baja();
    expect(a.pedir).not.toHaveBeenCalled();
  });

  it('si la tarjeta se va, deja de esperar', () => {
    const a = tarjeta();
    a.soltar();
    a.baja();
    expect(a.pedir).not.toHaveBeenCalled();
  });
});
