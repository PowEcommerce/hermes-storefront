// @vitest-environment jsdom
import { act, createElement as h, startTransition, Suspense, use, useState } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { renderToString } from 'react-dom/server';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { LinkClickGuard, NavigationProgress, onRouterTransitionStart } from '../src/navigation';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

/** La página que muestra el router: una promesa sin resolver = todavía no llegó. */
let irA: (pagina: Promise<string>) => void;
function Router() {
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
    expect(caja().textContent).toBe('ficha');
    expect(barra()).toBeNull();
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

  it('no ocupa lugar, no recibe clicks y toma el color de la variable', async () => {
    await navegar();
    await pasan(200);
    const { position, pointerEvents, background } = barra()!.style;
    expect({ position, pointerEvents }).toEqual({ position: 'fixed', pointerEvents: 'none' });
    expect(background).toBe('var(--navigation-progress-color, currentColor)');
    expect(barra()!.getAttribute('aria-hidden')).toBe('true');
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
