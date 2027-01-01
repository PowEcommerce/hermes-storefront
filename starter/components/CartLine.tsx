'use client';

import { useState, useTransition } from 'react';
import type { CartLine as Linea } from '@hermesecommerce/storefront';
import { fotoProps } from '@hermesecommerce/storefront/fotos';
import { cambiarCantidad } from '@/app/carrito/actions';
import { SIZES } from '@/lib/fotos';
import { medirCambioDeLinea } from '@/lib/medir-carrito';
import { textoDelTope, type LineaParaRegalar } from '@/lib/para-regalar';
import { formatearCentavos, preciosDeLinea } from '@/lib/precios';
import { CART_EVENT } from './CartBadge';

/** Una línea del carrito con +/− y quitar (Server Actions; la página se re-renderiza sola). */
export function CartLine({ line }: { line: Linea & LineaParaRegalar }) {
  const [pending, start] = useTransition();
  const [error, setError] = useState('');
  const precios = preciosDeLinea(line);
  // «Productos para regalar»: la línea puede tener su tope y una unidad a precio promocional.
  const tope = line.gift_max_quantity ?? null;
  const enElTope = tope !== null && line.quantity >= tope;
  const promo = line.gift_promo_price_cents ?? null;

  const cambiar = (qty: number) =>
    start(async () => {
      const r = await cambiarCantidad(line.id, qty);
      setError(r.ok ? '' : r.message);
      if (r.ok) medirCambioDeLinea(line, qty, r.cantidad);
      window.dispatchEvent(new Event(CART_EVENT));
    });

  return (
    <li className={`flex gap-4 py-4 ${pending ? 'opacity-50' : ''}`}>
      {line.image ? (
        <img {...fotoProps(line.image, 'miniatura', SIZES.carrito)} alt={line.title ?? ''} className="h-28 w-20 rounded-brand bg-muted object-cover" />
      ) : (
        <div className="h-28 w-20 rounded-brand bg-muted" />
      )}
      <div className="flex flex-1 flex-col gap-1 text-sm">
        <p className="font-medium">{line.title}</p>
        {line.properties.length > 0 && <p className="text-muted-fg">{line.properties.join(' · ')}</p>}
        {line.promotion_gift ? (
          // Lo suma y lo saca sola una promoción «Ítem gratis»: la API no deja cambiarlo.
          <p className="mt-auto text-muted-fg">Cantidad: {line.quantity}</p>
        ) : (
          <div className="mt-auto flex items-center gap-3">
            <div className="flex items-center rounded-brand border border-border">
              <button type="button" aria-label="Restar uno" className="h-8 w-8" disabled={pending} onClick={() => cambiar(line.quantity - 1)}>
                −
              </button>
              <span className="w-8 text-center" aria-live="polite">
                {line.quantity}
              </span>
              <button
                type="button"
                aria-label="Sumar uno"
                className="h-8 w-8 disabled:opacity-30"
                disabled={pending || line.quantity >= line.stock || enElTope}
                onClick={() => cambiar(line.quantity + 1)}
              >
                +
              </button>
            </div>
            <button type="button" className="text-muted-fg underline" disabled={pending} onClick={() => cambiar(0)}>
              Quitar
            </button>
          </div>
        )}
        {enElTope && <p className="text-xs text-muted-fg">{textoDelTope(tope)}</p>}
        {error && <p className="text-danger">{error}</p>}
      </div>
      <div className="text-right text-sm">
        <p className="font-medium">{precios.total}</p>
        {precios.tachado && <p className="text-muted-fg line-through">{precios.tachado}</p>}
        {promo !== null && line.quantity > 1 && (
          <p className="text-xs text-muted-fg">{promo === 0 ? 'Una unidad gratis' : `Una unidad a ${formatearCentavos(promo)}`}</p>
        )}
      </div>
    </li>
  );
}
