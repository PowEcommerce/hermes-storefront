import { matchSkuRecords, type SkuProduct } from '@hermesecommerce/storefront';
import { cardFromSku } from '@/lib/catalog';
import { SIZES } from '@/lib/fotos';
import { ROUTES } from '@/lib/links';
import { estaAgotado, leerShopTheLook } from '@/lib/shop-the-look';
import { Looks } from './shop-the-look/alPedido';
import type { LookParaDibujar, Prenda } from './shop-the-look/Looks';
import { BlockImage, color, type BlockProps } from './shared';

/** La prenda de un punto, o null si el catálogo no la devolvió (despublicada, sin precio de lista…). */
function prendaDe(products: readonly SkuProduct[], sku: string): Prenda | null {
  const [record] = matchSkuRecords(products, [sku]);
  const tarjeta = record && cardFromSku(record);
  if (!tarjeta) return null;
  // La ficha abre en el color de la foto.
  const opcion = record.variant?.main_property?.option_id;
  return {
    href: `${ROUTES.product(tarjeta.slug)}${opcion ? `?color=${opcion}` : ''}`,
    titulo: tarjeta.title,
    precio: tarjeta.price,
    precioAnterior: tarjeta.compareAt,
    agotada: estaAgotado(record),
  };
}

/**
 * «Shop the Look»: fotos de looks con un punto sobre cada prenda. Al tocarlo
 * aparece su ficha, con el nombre y el precio, que lleva al producto.
 *
 * No pide nada: las prendas salen del pedido único de la página (lib/content.ts),
 * así que nombre, precio y oferta son los del catálogo. La que el catálogo no
 * devuelve (por ejemplo, porque se quedó sin stock) no dibuja su punto.
 */
export function ShopTheLookBlock({ block, priority, products }: BlockProps & { products: readonly SkuProduct[] }) {
  const datos = leerShopTheLook(block);
  if (!datos) return null;
  const colores = block as { text_color?: unknown; text_colorsub?: unknown };
  const looks = datos.looks.map(
    (look, i): LookParaDibujar => ({
      foto: <BlockImage image={look.foto} mobileImage={look.fotoCelular} alt={look.alt} priority={priority && i === 0} altoFijo sizes={SIZES.look} className="block h-full w-full object-cover" />,
      puntos: look.puntos.flatMap(({ sku, x, y }) => {
        const prenda = prendaDe(products, sku);
        return prenda ? [{ x, y, prenda }] : [];
      }),
    }),
  );
  return (
    <Looks
      titulo={datos.titulo}
      bajada={datos.bajada}
      colorTitulo={color(colores.text_color)}
      colorBajada={color(colores.text_colorsub)}
      looks={looks}
    />
  );
}
