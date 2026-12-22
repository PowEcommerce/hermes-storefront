'use client';
/**
 * `@hermesecommerce/storefront/navigation` — que cada click se note (Next.js,
 * App Router, 15.3 o más nuevo).
 *
 *  - `NavigationProgress`: barra fina arriba de todo mientras el router cambia
 *    de página, sólo si tarda. Necesita `onRouterTransitionStart` exportada
 *    desde `instrumentation-client.ts`: ahí avisa Next que empezó una
 *    navegación (un <Link>, `router.push`, atrás/adelante).
 *  - `LinkClickGuard`: que mover apenas el mouse al tocar un link no se tome
 *    como arrastrarlo (el navegador cancela el click).
 *
 * `react` es peerDependency OPCIONAL: sólo la usa este subpath.
 */
import { createElement, useEffect, useRef, useState, useTransition, type ReactElement } from 'react';
import { hexColor } from './navigation-settings';

const EVENTO = 'hermes:navigation-start';

/**
 * Un <Link> a un archivo (una descarga) deja al router esperando una página que
 * no llega: pasado este tiempo la barra se va igual.
 */
const MAXIMO_MS = 15_000;

/**
 * Para `instrumentation-client.ts`:
 * `export { onRouterTransitionStart } from '@hermesecommerce/storefront/navigation';`
 *
 * Avisa por un evento de `window`, que corre en el acto: `NavigationProgress`
 * tiene que enterarse adentro del mismo gesto (ver abajo).
 */
export function onRouterTransitionStart(): void {
  window.dispatchEvent(new Event(EVENTO));
}

export interface NavigationProgressProps {
  /** Cuánto tiene que tardar la navegación para mostrar la barra, en ms (default 120). */
  delay?: number;
  /** `false`: no hay barra. Con `navigationProgressFrom`, lo que la marca eligió en Hermes. */
  enabled?: boolean;
  /**
   * `#RGB` o `#RRGGBB`. Sin color (o con otra cosa), el de `--navigation-progress-color`.
   */
  color?: string | null;
}

/**
 * La barra. No dibuja nada en el servidor, no ocupa lugar ni recibe clicks.
 * Color: `color`; sin él, la variable CSS `--navigation-progress-color` (sin
 * ella, el del texto).
 *
 * El final no se adivina: al empezar la navegación abre su propia transición, y
 * React termina juntas las que empiezan en el mismo gesto. Así se apaga cuando
 * el router muestra la página nueva, la de error, o la anterior si se volvió
 * atrás; y si Next pasa a una carga completa, sigue hasta que se va la página.
 */
export function NavigationProgress({ delay = 120, enabled = true, color }: NavigationProgressProps): ReactElement | null {
  const [navegando, empezar] = useTransition();
  const [, marcar] = useState(0);
  const [visible, setVisible] = useState(false);

  // Los relojes arrancan en el aviso y no en un efecto de `navegando`: si una
  // navegación no termina nunca, con la siguiente `navegando` ni cambia.
  const relojes = useRef<ReturnType<typeof setTimeout>[]>([]);
  // Una navegación que se resuelve en un solo render (atrás, en caché) no pasa
  // por `navegando`: sin esto, su reloj dejaría la barra prendida para la
  // siguiente, que aparecería de golpe.
  const enCurso = useRef(false);

  useEffect(() => {
    const alEmpezar = () => {
      empezar(() => marcar((n) => n + 1));
      relojes.current.forEach(clearTimeout);
      relojes.current = [
        setTimeout(() => enCurso.current && setVisible(true), delay),
        setTimeout(() => setVisible(false), MAXIMO_MS),
      ];
    };
    window.addEventListener(EVENTO, alEmpezar);
    return () => {
      window.removeEventListener(EVENTO, alEmpezar);
      relojes.current.forEach(clearTimeout);
    };
  }, [delay]);

  useEffect(() => {
    if (!navegando) return;
    enCurso.current = true;
    // No corta los relojes: si una navegación termina en otra (un redirect), ya
    // son los de la siguiente. Con `enCurso` en false, no hacen nada.
    return () => {
      enCurso.current = false;
      setVisible(false);
    };
  }, [navegando]);

  if (!enabled || !navegando || !visible) return null;
  return createElement('div', {
    ref: animar,
    'aria-hidden': true,
    'data-navigation-progress': '',
    style: {
      position: 'fixed',
      top: 0,
      left: 0,
      right: 0,
      zIndex: 2147483647,
      pointerEvents: 'none',
      transformOrigin: '0 50%',
      // Un borde y no un fondo: con colores forzados (alto contraste) el fondo no se ve.
      borderTop: `3px solid ${hexColor(color) ?? 'var(--navigation-progress-color, currentColor)'}`,
    },
  });
}

/**
 * Avanza rápido al principio y cada vez más lento, sin llegar al final. Con la
 * Web Animations API no hace falta ningún <style>, que una CSP con nonce
 * bloquearía. Con «reducir movimiento», la barra queda quieta y completa.
 */
function animar(el: HTMLElement | null): void {
  if (!el?.animate || window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;
  el.animate(
    [
      { transform: 'scaleX(0.1)', easing: 'ease-out' },
      { transform: 'scaleX(0.7)', offset: 0.15, easing: 'ease-out' },
      { transform: 'scaleX(0.95)' },
    ],
    { duration: 10_000, fill: 'forwards' },
  );
}

/**
 * Los navegadores dejan arrastrar los links y sus fotos: con correr el mouse
 * unos píxeles entre apretar y soltar, empieza un arrastre y el click se pierde.
 * Esto lo cancela en los links. No toca los arrastres propios
 * (`draggable="true"`) ni el de un texto seleccionado.
 *
 * Va junto con `-webkit-user-drag: none` en el CSS: Safari pierde el click en las
 * fotos aunque se cancele el arrastre, y en Chrome vale desde antes de hidratar.
 * Firefox no tiene esa propiedad: ahí alcanza con esto.
 */
export function LinkClickGuard(): null {
  useEffect(() => {
    const alArrastrar = (e: DragEvent) => {
      // Al arrastrar un texto seleccionado, el target es el nodo de texto.
      if (!(e.target instanceof Element) || !e.target.closest('a[href]')) return;
      if (e.target.closest('[draggable="true"]')) return;
      e.preventDefault();
    };
    document.addEventListener('dragstart', alArrastrar);
    return () => document.removeEventListener('dragstart', alArrastrar);
  }, []);
  return null;
}
