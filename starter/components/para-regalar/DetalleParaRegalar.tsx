'use client';

import { useEffect, useId, useRef, useState, type ReactNode } from 'react';
import { fotoProps } from '@hermesecommerce/storefront/fotos';
import { SIZES } from '@/lib/fotos';
import { sinImpuestosCents, type EstadoParaRegalar } from '@/lib/para-regalar';
import { formatearCentavos } from '@/lib/precios';
import { PrecioParaRegalar } from './piezas';

/**
 * «Ver detalle»: fotos, descripción y precio sin salir del carrito. Una ventana
 * en compu y una hoja desde abajo en el celular. Es un `<dialog>` modal: el
 * navegador encierra el foco, cierra con Escape y devuelve el foco al link.
 * Agregar o quitar no la cierra: el resultado se ve ahí mismo.
 */
export function DetalleParaRegalar({
  titulo,
  estado,
  aviso,
  error,
  accion,
  onCerrar,
}: {
  /** El título del bloque, arriba del nombre. */
  titulo: string;
  estado: EstadoParaRegalar;
  aviso: ReactNode;
  error: string;
  accion: ReactNode;
  onCerrar: () => void;
}) {
  const { producto } = estado;
  const sinImpuestos = sinImpuestosCents(estado);
  const ventana = useRef<HTMLDialogElement>(null);
  const id = useId();
  useEffect(() => {
    if (!ventana.current?.open) ventana.current?.showModal();
    // Que no se deslice la página de atrás.
    const { overflow } = document.body.style;
    document.body.style.overflow = 'hidden';
    return () => {
      document.body.style.overflow = overflow;
    };
  }, []);
  const cerrar = () => ventana.current?.close();

  return (
    <dialog
      ref={ventana}
      className="mx-auto mt-auto mb-0 w-full max-w-none bg-bg p-0 text-sm text-fg backdrop:bg-black/50 md:mb-auto md:max-w-3xl md:rounded-brand"
      aria-labelledby={id}
      onClose={onCerrar}
      onClick={(e) => e.target === e.currentTarget && cerrar()}
    >
      <div className="relative flex max-h-[92dvh] flex-col">
        <button type="button" className="absolute top-2 right-2 z-10 h-11 w-11 rounded-full bg-bg text-2xl leading-none" aria-label="Cerrar" onClick={cerrar}>
          <span aria-hidden="true">×</span>
        </button>
        {/* Se desliza esto; el botón de agregar queda siempre a la vista. */}
        <div className={`min-h-0 flex-1 overflow-y-auto overscroll-contain ${producto.images.length ? 'md:grid md:grid-cols-2' : ''}`}>
          <Fotos fotos={producto.images} nombre={producto.title} />
          <div className={`p-4 wrap-anywhere md:p-6 md:pt-14 ${producto.images.length ? '' : 'pt-14'}`}>
            <p className="text-xs text-muted-fg">{titulo}</p>
            <h2 id={id} className="text-xl font-semibold">
              {producto.title}
            </h2>
            {producto.tagline && <p className="text-muted-fg">{producto.tagline}</p>}
            <PrecioParaRegalar estado={estado} />
            {sinImpuestos !== null && <p className="text-xs text-muted-fg">Precio sin impuestos nacionales: {formatearCentavos(sinImpuestos)}</p>}
            {aviso}
            {producto.description && (
              <div className="prose-html mt-4 border-t border-border pt-2" dangerouslySetInnerHTML={{ __html: producto.description }} />
            )}
          </div>
        </div>
        <div className="border-t border-border p-4 pb-[max(1rem,env(safe-area-inset-bottom))]">
          <p className="mb-2 text-danger empty:hidden" role="alert">
            {error}
          </p>
          {accion}
        </div>
      </div>
    </dialog>
  );
}

/** Las fotos: una tira que se desliza con el dedo, con flechas. */
function Fotos({ fotos, nombre }: { fotos: string[]; nombre: string }) {
  const tira = useRef<HTMLDivElement>(null);
  const [actual, setActual] = useState(0);
  if (!fotos.length) return null;
  const ir = (paso: number) => {
    const el = tira.current;
    el?.scrollTo({ left: ((actual + paso + fotos.length) % fotos.length) * el.clientWidth });
  };
  return (
    <div className="relative min-w-0 md:sticky md:top-0 md:self-start">
      <div
        ref={tira}
        className="flex snap-x snap-mandatory overflow-x-auto scroll-smooth bg-muted [scrollbar-width:none]"
        onScroll={(e) => setActual(Math.round(e.currentTarget.scrollLeft / Math.max(1, e.currentTarget.clientWidth)))}
      >
        {fotos.map((src, i) => (
          <img
            key={src}
            {...fotoProps(src, 'ficha', SIZES.detalle)}
            alt={i === 0 ? nombre : `${nombre}, foto ${i + 1}`}
            className="h-[44dvh] w-full shrink-0 snap-start object-contain md:h-[60dvh]"
            loading={i === 0 ? 'eager' : 'lazy'}
            decoding="async"
          />
        ))}
      </div>
      {fotos.length > 1 && (
        <div className="absolute bottom-2 left-1/2 flex -translate-x-1/2 items-center rounded-brand bg-bg text-xs whitespace-nowrap">
          <button type="button" className="h-11 w-11 text-xl" aria-label="Foto anterior" onClick={() => ir(-1)}>
            <span aria-hidden="true">‹</span>
          </button>
          <span aria-live="polite">
            <span className="sr-only">Foto </span>
            {actual + 1} de {fotos.length}
          </span>
          <button type="button" className="h-11 w-11 text-xl" aria-label="Foto siguiente" onClick={() => ir(1)}>
            <span aria-hidden="true">›</span>
          </button>
        </div>
      )}
    </div>
  );
}
