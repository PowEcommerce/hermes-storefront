'use client';

import { useEffect } from 'react';
import { trackSearchPurchase } from '@hermesecommerce/storefront/search';
import { trackGoPersonalPurchase } from '@hermesecommerce/storefront/gopersonal';
import { trackGtmPurchase, type GtmPurchase } from '@hermesecommerce/storefront/gtm';

/**
 * La compra terminó (estado leído server-side): manda `purchase-complete` por
 * los productos que se agregaron al carrito desde el buscador inteligente.
 * Sin ninguno (o sin la app), no hace nada. Recargar no duplica (por order_id).
 * Con Go Personal prendido además le avisa la compra (transactionId = order_id).
 * `purchase` es el evento de Google Tag Manager: viene null si el pago no está
 * acreditado. Es el único lugar que lo manda (la vuelta no pasa por la
 * confirmación del checkout) y sale una sola vez por pedido.
 */
export function MedirCompra({ orderId, purchase }: { orderId: number; purchase: GtmPurchase | null }) {
  useEffect(() => {
    trackSearchPurchase({ order_id: orderId });
    trackGoPersonalPurchase({ transactionId: orderId });
    if (purchase) trackGtmPurchase(purchase);
  }, [orderId, purchase]);
  return null;
}
