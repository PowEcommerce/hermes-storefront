// Lo que se mide al cambiar la cantidad de una línea o sacarla: Go Personal y
// Google Tag Manager. Con las dos apagadas no hace nada; nunca tira.
import type { CartLine } from '@hermesecommerce/storefront';
import { goPersonalCartLines, trackGoPersonalQuantityChange } from '@hermesecommerce/storefront/gopersonal';
import { gtmRemoveFromCartFrom, trackGtm } from '@hermesecommerce/storefront/gtm';

/** `line` como estaba ANTES; `pedida`, la cantidad que se pidió; `quedaron`, las unidades que dejó la API. */
export function medirCambioDeLinea(line: CartLine, pedida: number, quedaron = pedida) {
  // Go Personal: `cart` si subió, `remove-cart` si bajó.
  trackGoPersonalQuantityChange({
    productId: line.item_id,
    from: line.quantity,
    to: pedida,
    price: goPersonalCartLines([line])[0]?.price ?? null,
  });
  // `remove_from_cart` con las unidades que se sacaron de verdad; subir la cantidad no es un evento.
  trackGtm(gtmRemoveFromCartFrom(line, line.quantity - quedaron));
}
