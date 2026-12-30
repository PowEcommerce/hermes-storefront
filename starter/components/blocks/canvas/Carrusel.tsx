'use client';
import { Children, useEffect, useRef, useState, useSyncExternalStore, type KeyboardEvent, type ReactNode, type TouchEvent } from 'react';
import { BotonDePausa } from './BotonDePausa';
import styles from './Carrusel.module.css';

/** Sin un gesto, el primer cambio automático cae recién acá. */
const PRIMER_CAMBIO_MS = 15_000;
const GESTOS = ['pointerdown', 'touchstart', 'keydown', 'scroll', 'mousemove'] as const;
/** Lo que hay que arrastrar para pasar de slide. */
const ARRASTRE_PX = 50;

const sinCambios = () => () => {};

/**
 * Si el carrusel ya puede pasar solo: desde el primer gesto de la persona o a
 * los 15 s. Así un slide nuevo no tapa lo que se está leyendo mientras la página
 * todavía carga (ni empeora el Speed Index).
 */
function useArranque(activo: boolean, intervaloMs: number): boolean {
  const [arrancado, setArrancado] = useState(false);
  useEffect(() => {
    if (!activo || arrancado) return;
    const arrancar = (e?: Event) => {
      // El scroll de un elemento (no de la página) puede no ser de la persona.
      if (e?.type === 'scroll' && e.target instanceof Element) return;
      setArrancado(true);
    };
    GESTOS.forEach((g) => window.addEventListener(g, arrancar, { capture: true, passive: true }));
    const tope = window.setTimeout(arrancar, Math.max(0, PRIMER_CAMBIO_MS - intervaloMs));
    return () => {
      GESTOS.forEach((g) => window.removeEventListener(g, arrancar, { capture: true }));
      window.clearTimeout(tope);
    };
  }, [activo, arrancado, intervaloMs]);
  return arrancado;
}

/**
 * Los slides de «Armá tu bloque», cuando hay dos o más. Los dibuja el servidor;
 * acá van las flechas, los puntos, la pausa y el paso solo.
 *
 * - Con `slide`, es una fila que se desliza (`scroll-snap`): el dedo, el
 *   trackpad y el teclado andan aunque no haya JavaScript. Con `fade`, los
 *   slides van uno encima del otro; hasta que arranca el JavaScript es la misma
 *   fila, y mide lo mismo.
 * - El paso solo se frena con el mouse encima, con el foco adentro, con la
 *   pestaña atrás, fuera de la pantalla, con el botón de pausa y si la persona
 *   pidió menos movimiento.
 */
export default function Carrusel({
  cada,
  flechas,
  puntos,
  fundido,
  conPausa,
  children,
}: {
  /** Cada cuántos segundos pasa solo; null, no pasa. */
  cada: number | null;
  flechas: boolean;
  puntos: boolean;
  fundido: boolean;
  conPausa: boolean;
  children: ReactNode;
}) {
  const slides = Children.toArray(children);
  const total = slides.length;
  const caja = useRef<HTMLDivElement>(null);
  const fila = useRef<HTMLDivElement>(null);
  const toque = useRef<{ x: number; y: number } | null>(null);
  const [actual, setActual] = useState(0);
  // En el servidor y al hidratar, la fila; después, encimados si lo eligieron.
  const encimados = useSyncExternalStore(sinCambios, () => fundido, () => false);
  const [pausado, setPausado] = useState(false);
  const [ocupado, setOcupado] = useState(false);
  const intervaloMs = (cada ?? 0) * 1000;
  const arrancado = useArranque(cada !== null, intervaloMs);

  const ir = (indice: number) => {
    const destino = (indice + total) % total;
    const el = fila.current;
    if (encimados || !el) return setActual(destino);
    const quieto = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    el.scrollTo({ left: destino * el.clientWidth, behavior: quieto ? 'auto' : 'smooth' });
  };

  useEffect(() => {
    if (!intervaloMs || !arrancado || pausado || ocupado) return;
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    const id = window.setInterval(() => {
      const r = caja.current?.getBoundingClientRect();
      if (r && r.bottom > 0 && r.top < window.innerHeight && !document.hidden) ir(actual + 1);
    }, intervaloMs);
    return () => window.clearInterval(id);
    // `actual`: cada slide se queda su tiempo entero, también si se pasó a mano.
    // eslint-disable-next-line react-hooks/exhaustive-deps -- `ir` depende sólo de lo que ya está acá
  }, [intervaloMs, arrancado, pausado, ocupado, actual, encimados]);

  const alDeslizar = () => {
    const el = fila.current;
    if (el && el.clientWidth > 0 && !encimados) setActual(Math.min(total - 1, Math.round(el.scrollLeft / el.clientWidth)));
  };

  // Encimados no hay fila que deslizar: el dedo pasa de a uno.
  const alTocar = (e: TouchEvent) => {
    const enLosProductos = (e.target as HTMLElement).closest('[data-productos]');
    toque.current = e.touches.length === 1 && !enLosProductos ? { x: e.touches[0].clientX, y: e.touches[0].clientY } : null;
  };
  const alSoltar = (e: TouchEvent) => {
    const desde = toque.current;
    toque.current = null;
    if (!encimados || !desde) return;
    const dx = e.changedTouches[0].clientX - desde.x;
    const dy = e.changedTouches[0].clientY - desde.y;
    if (Math.abs(dx) >= ARRASTRE_PX && Math.abs(dx) > Math.abs(dy)) ir(actual + (dx < 0 ? 1 : -1));
  };

  const alTeclado = (e: KeyboardEvent) => {
    if ((e.key !== 'ArrowLeft' && e.key !== 'ArrowRight') || e.altKey || e.ctrlKey || e.metaKey || e.shiftKey) return;
    // Sólo en los controles: adentro de un slide las flechas son de lo que haya ahí.
    const el = e.target as HTMLElement;
    if (!el.closest('button') || el.closest('[data-slide]')) return;
    e.preventDefault();
    ir(actual + (e.key === 'ArrowRight' ? 1 : -1));
  };

  return (
    <div
      ref={caja}
      className={styles.carrusel}
      role="region"
      aria-roledescription="carrusel"
      aria-label="Destacados"
      onKeyDown={alTeclado}
      onPointerEnter={(e) => e.pointerType === 'mouse' && setOcupado(true)}
      onPointerLeave={() => setOcupado(false)}
      onFocus={(e) => (e.target as HTMLElement).matches(':focus-visible') && setOcupado(true)}
      onBlur={() => setOcupado(false)}
    >
      <div
        ref={fila}
        className={styles.fila}
        data-encimados={encimados || undefined}
        onScroll={alDeslizar}
        onTouchStart={alTocar}
        onTouchEnd={alSoltar}
      >
        {slides.map((slide, i) => (
          <div
            key={i}
            className={styles.lugar}
            role="group"
            aria-roledescription="slide"
            aria-label={`${i + 1} de ${total}`}
            data-actual={i === actual || undefined}
            // El que no se ve no recibe el foco (en la fila, el foco lo trae).
            inert={(encimados && i !== actual) || undefined}
          >
            {slide}
          </div>
        ))}
      </div>
      {flechas && (
        <>
          <button type="button" className={`${styles.flecha} ${styles.anterior}`} onClick={() => ir(actual - 1)} aria-label="Anterior">
            <Flecha />
          </button>
          <button type="button" className={`${styles.flecha} ${styles.siguiente}`} onClick={() => ir(actual + 1)} aria-label="Siguiente">
            <Flecha />
          </button>
        </>
      )}
      {puntos && (
        <div className={styles.puntos}>
          {slides.map((_, i) => (
            <button
              key={i}
              type="button"
              className={styles.punto}
              aria-label={`Ir al ${i + 1} de ${total}`}
              aria-current={i === actual || undefined}
              onClick={() => ir(i)}
            />
          ))}
        </div>
      )}
      {conPausa && <BotonDePausa alCambiar={setPausado} />}
    </div>
  );
}

function Flecha() {
  return (
    <svg viewBox="0 0 20 20" width="20" height="20" aria-hidden="true">
      <path d="M12.5 4L6.5 10L12.5 16" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}
