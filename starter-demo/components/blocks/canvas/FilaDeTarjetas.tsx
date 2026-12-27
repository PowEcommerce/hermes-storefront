'use client';
import { useCallback, useEffect, useRef, useState, type CSSProperties, type ReactNode } from 'react';
import styles from './FilaDeTarjetas.module.css';

/**
 * Los productos de una pieza: una fila de tarjetas que se desliza y frena en
 * cada una (`scroll-snap`). Las tarjetas las dibuja el servidor; esto suma las
 * flechas de compu. Sin JavaScript se desliza igual.
 */
export default function FilaDeTarjetas({ columnas, children }: { columnas: number; children: ReactNode }) {
  const pista = useRef<HTMLUListElement>(null);
  const [lados, setLados] = useState({ antes: false, despues: false });

  const medir = useCallback(() => {
    const el = pista.current;
    if (el) setLados({ antes: el.scrollLeft > 1, despues: el.scrollLeft + el.clientWidth < el.scrollWidth - 1 });
  }, []);

  useEffect(() => {
    const el = pista.current;
    if (!el) return;
    // Avisa también al empezar a mirar: es la primera medida.
    const tamano = new ResizeObserver(medir);
    tamano.observe(el);
    el.addEventListener('scroll', medir, { passive: true });
    return () => {
      tamano.disconnect();
      el.removeEventListener('scroll', medir);
    };
  }, [medir]);

  const correr = (lado: 1 | -1) => {
    const el = pista.current;
    const quieto = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    el?.scrollBy({ left: lado * el.clientWidth, behavior: quieto ? 'auto' : 'smooth' });
  };

  return (
    <div className={styles.fila} role="region" aria-label="Productos" style={{ '--columnas': columnas } as CSSProperties}>
      <ul ref={pista} className={styles.pista}>
        {children}
      </ul>
      <button type="button" className={`${styles.flecha} ${styles.anterior}`} aria-label="Ver los anteriores" disabled={!lados.antes} onClick={() => correr(-1)}>
        <Flecha d="M15 5l-7 7 7 7" />
      </button>
      <button type="button" className={`${styles.flecha} ${styles.siguiente}`} aria-label="Ver los siguientes" disabled={!lados.despues} onClick={() => correr(1)}>
        <Flecha d="M9 5l7 7-7 7" />
      </button>
    </div>
  );
}

function Flecha({ d }: { d: string }) {
  return (
    <svg viewBox="0 0 24 24" width="20" height="20" aria-hidden="true">
      <path d={d} fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}
