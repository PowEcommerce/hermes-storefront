// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { gtmSizeGuideFrom, isSizeGuideTitle, trackGtm, watchGtmSizeGuide, type GtmEvent } from '../src/gtm';

const FICHA = {
  event: 'view_item',
  ecommerce: { currency: 'ARS', value: 10, items: [{ item_id: '501', item_name: 'Jean Recto', item_category: 'Jeans', price: 10 }] },
} as unknown as GtmEvent<'view_item'>;
const EVENTO = { event: 'click_tabla_talle', item_id: '501', item_name: 'Jean Recto', item_category: 'Jeans' };

const w = window as unknown as { dataLayer?: unknown };
const capa = () => w.dataLayer as Array<{ event?: string }>;
/** Los eventos que salieron, ya pasado el toque. */
const salieron = () => {
  vi.runAllTimers();
  return capa().filter((e) => e.event);
};
const tocar = (selector: string) =>
  document.querySelector(selector)!.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true }));
const solapa = (titulo: string, attrs = '') =>
  `<details ${attrs}><summary>${titulo}</summary><div><p>Contenido</p></div></details>`;

let dejar: () => void;
beforeEach(() => {
  vi.useFakeTimers();
  w.dataLayer = [];
  dejar = watchGtmSizeGuide(FICHA);
});
afterEach(() => {
  dejar();
  delete w.dataLayer;
  vi.useRealTimers();
});

describe('gtmSizeGuideFrom', () => {
  it('los datos del view_item de la ficha, sueltos', () => {
    expect(gtmSizeGuideFrom(FICHA)).toEqual(EVENTO);
    expect(trackGtm(gtmSizeGuideFrom(FICHA))).toBe(true);
    expect(capa()).toEqual([{ ecommerce: null }, EVENTO]);
  });

  it('sin ficha, con otro evento o con un dato raro: null, sin tirar', () => {
    const malos = [null, undefined, 7, {}, { event: 'view_item' }, { event: 'view_item', ecommerce: { items: [] } }, { ...FICHA, event: 'view_cart' }];
    for (const malo of malos) expect(gtmSizeGuideFrom(malo as never)).toBeNull();
  });
});

describe('isSizeGuideTitle', () => {
  it('guía o tabla de talles, sin mirar acentos, mayúsculas ni espacios', () => {
    const si = ['Guía de talles', 'GUIA DE TALLES', 'Gui\u0301a de talles', ' tabla\n de\u00a0talles ', 'Tabla de talle', 'Guía talles', 'Guía de talles y cuidados', 'Ver tabla de talles'];
    for (const t of si) expect(isSizeGuideTitle(t), t).toBe(true);
  });

  it('lo demás, no: ni «Detalles» ni el recomendador de talles', () => {
    const no = ['Detalles', 'Tabla de detalles', '¿Qué talle soy?', 'Saber mi talle', 'Talle', 'Guía de cuidados', '', null, undefined];
    for (const t of no) expect(isSizeGuideTitle(t), String(t)).toBe(false);
  });
});

describe('watchGtmSizeGuide', () => {
  it('una vez por apertura: cerrarla no cuenta, abrirla de nuevo sí', () => {
    document.body.innerHTML = solapa('<span>Guía de <b>Talles</b></span>');
    tocar('b');
    expect(document.querySelector('details')!.open).toBe(true);
    expect(salieron()).toEqual([EVENTO]);
    tocar('summary');
    expect(document.querySelector('details')!.open).toBe(false);
    expect(salieron()).toHaveLength(1);
    tocar('summary');
    expect(salieron()).toHaveLength(2);
  });

  it('otra solapa, el contenido de la guía o un link suelto a la guía no son abrirla', () => {
    document.body.innerHTML = `${solapa('Detalles', 'id="d"')}${solapa('Guía de talles', 'id="g" open')}<a href="#guia">Guía de talles</a>`;
    tocar('#d summary');
    tocar('#g p');
    tocar('a');
    expect(salieron()).toEqual([]);
  });

  it('sale después del toque, no durante; y aunque la tienda corte el evento', () => {
    document.body.innerHTML = solapa('Tabla de talles');
    document.querySelector('summary')!.addEventListener('click', (e) => e.stopPropagation());
    tocar('summary');
    expect(capa()).toEqual([]);
    expect(salieron()).toEqual([EVENTO]);
  });

  it('un botón propio con data-guia-de-talles, diga lo que diga y esté donde esté', () => {
    document.body.innerHTML = `<dialog open><button data-guia-de-talles><svg><path/></svg>Ayuda</button></dialog>`;
    tocar('path');
    tocar('button');
    expect(salieron()).toHaveLength(2);
  });

  it('un botón que dice que ya está abierto, la cierra', () => {
    for (const estado of ['aria-expanded', 'aria-selected']) {
      document.body.innerHTML = `<button data-guia-de-talles ${estado}="true">Talles</button>`;
      tocar('button');
      expect(salieron(), estado).toEqual([]);
      document.querySelector('button')!.setAttribute(estado, 'false');
      tocar('button');
      expect(salieron(), estado).toEqual([EVENTO]);
      w.dataLayer = [];
    }
  });

  it('una solapa con otro título, marcada en el título o en el <details>', () => {
    document.body.innerHTML = `<details><summary data-guia-de-talles>Medidas</summary></details>${solapa('Medidas', 'data-guia-de-talles id="d"')}`;
    tocar('summary');
    expect(salieron()).toHaveLength(1);
    tocar('#d summary');
    expect(salieron()).toHaveLength(2);
    tocar('#d p');
    tocar('#d summary');
    expect(salieron()).toHaveLength(2);
  });

  it('las solapas de adentro de la guía ya abierta no la cuentan otra vez', () => {
    for (const ventana of ['<dialog open>', '<div role="dialog">', '<div aria-modal="true">']) {
      document.body.innerHTML = `${ventana}${solapa('Tabla de talles')}`;
      tocar('summary');
      expect(salieron(), ventana).toEqual([]);
    }
  });

  it('al dejar de escuchar (otra página, otro color) no queda nada colgado', () => {
    document.body.innerHTML = solapa('Guía de talles');
    dejar();
    tocar('summary');
    expect(salieron()).toEqual([]);
  });

  it('sin ficha o sin contenedor no escucha; con la medición rota la guía se abre igual', () => {
    document.body.innerHTML = solapa('Guía de talles');
    dejar();
    const escuchar = vi.spyOn(document, 'addEventListener');
    for (const nada of [null, undefined, { event: 'view_cart', ecommerce: {} }]) watchGtmSizeGuide(nada)();
    expect(escuchar).not.toHaveBeenCalled();
    escuchar.mockRestore();

    dejar = watchGtmSizeGuide(FICHA);
    w.dataLayer = Object.assign([], { push: () => { throw new Error('tag roto'); } });
    tocar('summary');
    expect(() => vi.runAllTimers()).not.toThrow();
    expect(document.querySelector('details')!.open).toBe(true);
    delete w.dataLayer;
    tocar('summary');
    tocar('summary');
    expect(() => vi.runAllTimers()).not.toThrow();
    expect(w).not.toHaveProperty('dataLayer');
  });

  it('en el servidor no hace nada', () => {
    vi.stubGlobal('document', undefined);
    expect(() => watchGtmSizeGuide(FICHA)()).not.toThrow();
    vi.unstubAllGlobals();
  });
});
