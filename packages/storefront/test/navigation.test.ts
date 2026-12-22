// @vitest-environment jsdom
import { act, createElement as h, startTransition, Suspense, use, useLayoutEffect, useState } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { renderToString } from 'react-dom/server';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { navigationProgressFrom } from '../src/navigation-settings';
import { LinkClickGuard, NavigationProgress, onRouterTransitionStart, type NavigationProgressProps } from '../src/navigation';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

/** La página que muestra el router: una promesa sin resolver = todavía no llegó. */
let irA: (pagina: string | Promise<string>) => void;
/** Lo que se ve en cada cuadro: el texto de la página y si está la barra. */
let cuadros: [string | null, boolean][];
/** Lo que hace una página apenas se dibuja (un redirect). */
let alDibujar: ((pagina: string | null) => void) | undefined;
function Router() {
  useLayoutEffect(() => {
    cuadros.push([caja().textContent, barra() !== null]);
    alDibujar?.(caja().textContent);
  });
  const [pagina, setPagina] = useState<string | Promise<string>>('inicio');
  irA = setPagina;
  return h('main', null, typeof pagina === 'string' ? pagina : use(pagina));
}

/** Como navega Next: el aviso y el cambio de estado, adentro de la misma transición. */
async function navegar() {
  let llega!: (html: string) => void;
  const pagina = new Promise<string>((r) => (llega = r));
  await act(async () =>
    startTransition(() => {
      onRouterTransitionStart();
      irA(pagina);
    }),
  );
  return (html: string) => act(async () => llega(html));
}

let root: Root;
const caja = () => document.getElementById('app')!;
const barra = () => document.querySelector<HTMLElement>('[data-navigation-progress]');
const pasan = (ms: number) => act(async () => void (await vi.advanceTimersByTimeAsync(ms)));

beforeEach(async () => {
  cuadros = [];
  alDibujar = undefined;
  vi.useFakeTimers();
  vi.stubGlobal('matchMedia', () => ({ matches: false }));
  document.body.innerHTML = '<div id="app"></div>';
  root = createRoot(caja());
  await act(async () => root.render(h(Suspense, null, h(NavigationProgress), h(LinkClickGuard), h(Router))));
});

afterEach(async () => {
  await act(async () => root.unmount());
  delete (Element.prototype as { animate?: unknown }).animate;
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

describe('NavigationProgress', () => {
  it('en el servidor no dibuja nada', () => {
    expect(renderToString(h(NavigationProgress))).toBe('');
  });

  it('aparece recién a los 120 ms y se va cuando llega la página', async () => {
    const llega = await navegar();
    await pasan(110);
    expect(barra()).toBeNull();
    await pasan(20);
    expect(barra()).not.toBeNull();
    expect(caja().textContent).toBe('inicio');
    await llega('ficha');
    expect(barra()).toBeNull();
    expect(cuadros.at(-1)).toEqual(['ficha', false]); // junto con la página, no un cuadro después
  });

  it('si la página llega enseguida no aparece nunca', async () => {
    const llega = await navegar();
    await pasan(50);
    await llega('ficha');
    await pasan(1000);
    expect(barra()).toBeNull();
  });

  it('otra navegación en el medio: sigue hasta que llega la última', async () => {
    await navegar(); // ésta no llega nunca: la reemplaza la siguiente
    await pasan(200);
    const llega = await navegar();
    expect(barra()).not.toBeNull();
    await llega('la segunda');
    expect(caja().textContent).toBe('la segunda');
    expect(barra()).toBeNull();
  });

  it('si la página no llega nunca (el link era una descarga) se va sola', async () => {
    await navegar();
    await pasan(14_000);
    expect(barra()).not.toBeNull();
    await pasan(1_500);
    expect(barra()).toBeNull();
  });

  it('después de una que no terminó nunca, la siguiente vuelve a mostrar la barra', async () => {
    await navegar();
    await pasan(20_000);
    expect(barra()).toBeNull();
    const llega = await navegar();
    await pasan(130);
    expect(barra()).not.toBeNull();
    await llega('ficha');
    expect(barra()).toBeNull();
  });

  it('el tope se cuenta desde la última navegación', async () => {
    await navegar();
    await pasan(14_000);
    await navegar();
    await pasan(14_000);
    expect(barra()).not.toBeNull();
    await pasan(1_500);
    expect(barra()).toBeNull();
  });

  it('cada navegación vuelve a esperar los 120 ms', async () => {
    const primera = await navegar();
    await pasan(200);
    await primera('una');
    const segunda = await navegar();
    await pasan(110);
    expect(barra()).toBeNull();
    await pasan(20);
    expect(barra()).not.toBeNull();
    await segunda('dos');
    expect(barra()).toBeNull();
  });

  it('después de volver atrás (en caché, un solo render), la siguiente espera igual los 120 ms', async () => {
    // Adentro de `popstate` React resuelve la transición en el acto (mira
    // `window.event`): `navegando` no llega a cambiar.
    vi.stubGlobal('event', new PopStateEvent('popstate'));
    await act(async () =>
      startTransition(() => {
        onRouterTransitionStart();
        irA('listado');
      }),
    );
    vi.stubGlobal('event', undefined);
    expect(caja().textContent).toBe('listado');
    await pasan(500);
    expect(barra()).toBeNull();

    const llega = await navegar();
    expect(barra()).toBeNull();
    await pasan(110);
    expect(barra()).toBeNull();
    await pasan(20);
    expect(barra()).not.toBeNull();
    await llega('ficha');
    expect(cuadros.some(([pagina, conBarra]) => pagina === 'ficha' && conBarra)).toBe(false);
  });

  it('una página que al llegar redirige a otra que tarda: la barra vuelve a los 120 ms', async () => {
    const llega = await navegar();
    await pasan(50);
    let segunda!: (html: string) => void;
    alDibujar = (pagina) => {
      if (pagina !== 'redirige') return;
      alDibujar = undefined;
      startTransition(() => {
        onRouterTransitionStart();
        irA(new Promise<string>((r) => (segunda = r)));
      });
    };
    await llega('redirige');
    await pasan(130);
    expect(barra()).not.toBeNull();
    await act(async () => segunda('destino'));
    expect(caja().textContent).toBe('destino');
    expect(barra()).toBeNull();
  });

  it('al desmontar no queda ningún reloj corriendo', async () => {
    await navegar();
    expect(vi.getTimerCount()).toBeGreaterThan(0);
    await act(async () => root.render(null));
    expect(vi.getTimerCount()).toBe(0);
  });

  it('al desmontar deja de escuchar', async () => {
    await act(async () => root.render(null));
    onRouterTransitionStart();
    expect(vi.getTimerCount()).toBe(0);
  });

  it('no ocupa lugar, no recibe clicks y toma el color de la variable', async () => {
    await navegar();
    await pasan(200);
    const { position, pointerEvents, borderTop } = barra()!.style;
    expect({ position, pointerEvents }).toEqual({ position: 'fixed', pointerEvents: 'none' });
    expect(borderTop).toBe('3px solid var(--navigation-progress-color, currentColor)');
    expect(barra()!.getAttribute('aria-hidden')).toBe('true');
  });

  describe('con lo que la marca eligió en Hermes', () => {
    const con = async (props: NavigationProgressProps) => {
      await act(async () => root.render(h(Suspense, null, h(NavigationProgress, props), h(Router))));
      await navegar();
      await pasan(200);
      return barra();
    };

    it('apagada no aparece', async () => {
      expect(await con(navigationProgressFrom({ navigation_progress: { enabled: false, color: '#e4002b' } }))).toBeNull();
    });

    it('con color, usa ése y no el de la variable', async () => {
      const b = await con(navigationProgressFrom({ navigation_progress: { enabled: true, color: '#e4002b' } }));
      expect(b!.style.borderTop).toBe('3px solid rgb(228, 0, 43)');
    });

    it.each([null, undefined, 'red;}body{display:none', 'var(--x)'])('color %j: el de la tienda', async (color) => {
      expect((await con({ color }))!.style.borderTop).toBe('3px solid var(--navigation-progress-color, currentColor)');
    });
  });

  it.each([
    [false, 1],
    [true, 0],
  ])('con «reducir movimiento» en %s, se anima %i veces', async (matches, veces) => {
    vi.stubGlobal('matchMedia', () => ({ matches }));
    const animate = vi.fn();
    Object.assign(Element.prototype, { animate });
    await navegar();
    await pasan(200);
    expect(barra()).not.toBeNull();
    expect(animate).toHaveBeenCalledTimes(veces);
  });
});

describe('LinkClickGuard', () => {
  /** ¿El navegador puede empezar el arrastre? */
  const arrastra = (nodo: Node) => nodo.dispatchEvent(new Event('dragstart', { bubbles: true, cancelable: true }));
  const poner = (html: string) => {
    const div = document.createElement('div');
    div.innerHTML = html;
    document.body.append(div);
    return div;
  };

  it('un link y su foto no se arrastran', () => {
    const d = poner('<a href="/x"><img><span>Remera</span></a>');
    expect(arrastra(d.querySelector('a')!)).toBe(false);
    expect(arrastra(d.querySelector('img')!)).toBe(false);
  });

  it('lo demás sí: texto seleccionado, fotos sueltas y arrastres propios', () => {
    const d = poner('<a href="/x">Remera</a><img><a href="/y" draggable="true"><i></i></a><li draggable="true"><a href="/z"></a></li>');
    expect(arrastra(d.querySelector('a')!.firstChild!)).toBe(true);
    expect(arrastra(d.querySelector('img')!)).toBe(true);
    expect(arrastra(d.querySelector('i')!)).toBe(true);
    expect(arrastra(d.querySelector('li')!)).toBe(true);
  });

  it('al sacarlo deja todo como estaba', async () => {
    const d = poner('<a href="/x"></a>');
    await act(async () => root.render(null));
    expect(arrastra(d.querySelector('a')!)).toBe(true);
  });
});
