'use client';
import { useEffect, useRef, useState } from 'react';
import { fotoSrc } from '@hermesecommerce/storefront/fotos';

/**
 * mp4 muteado en loop (como un gif): los <source> se ponen recién cuando el
 * video se acerca a la pantalla, así no se baja nada que no se vea. El de
 * mobile va con `media` (hasta 767px). Con "reducir movimiento" no arranca
 * solo: queda con controles, o quieto si es de `fondo` (va detrás del contenido).
 * Tampoco arranca en un «Armá tu bloque» frenado con su botón (`data-quieto`).
 */
export function LazyVideo({
  src,
  mobileSrc,
  poster,
  eager,
  fondo,
  etiqueta,
}: {
  src: string;
  mobileSrc?: string | null;
  poster?: string | null;
  eager?: boolean;
  fondo?: boolean;
  /** Qué se ve, para quien no ve la pantalla. */
  etiqueta?: string;
}) {
  const ref = useRef<HTMLVideoElement>(null);
  const [visible, setVisible] = useState(Boolean(eager));

  useEffect(() => {
    const el = ref.current;
    if (visible || !el) return;
    const io = new IntersectionObserver(
      (es) => {
        if (es.some((e) => e.isIntersecting)) {
          setVisible(true);
          io.disconnect();
        }
      },
      { rootMargin: '300px' },
    );
    io.observe(el);
    return () => io.disconnect();
  }, [visible]);

  useEffect(() => {
    const el = ref.current;
    if (!visible || !el) return;
    const menosMovimiento = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    const quieto = menosMovimiento || el.closest('[data-quieto]') !== null;
    if (menosMovimiento && !fondo) el.controls = true;
    else if (quieto) el.preload = 'auto'; // el primer cuadro
    el.load();
    if (!quieto) el.play().catch(() => {});
  }, [visible, fondo]);

  return (
    <video
      ref={ref}
      muted
      loop
      playsInline
      preload="none"
      poster={fotoSrc(poster, 'banner') || undefined}
      aria-label={etiqueta}
      className="block h-auto w-full"
    >
      {visible && mobileSrc && mobileSrc !== src && <source src={mobileSrc} type="video/mp4" media="(max-width: 767px)" />}
      {visible && <source src={src} type="video/mp4" />}
    </video>
  );
}
