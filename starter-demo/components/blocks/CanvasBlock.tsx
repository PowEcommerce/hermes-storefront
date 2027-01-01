import type { SkuProduct } from '@hermesecommerce/storefront';
import { anclaDe, conFotoDeFondo, leerCanvas, seMueveSinParar, type BloqueCanvas, type Canvas, type ContenidoDePieza, type Pieza } from '@/lib/canvas';
import { cardsFor, type ProductCardData } from '@/lib/catalog';
import type { ProductsByCategory } from '@/lib/content';
import { sizesDeFilaDeTarjetas } from '@/lib/fotos';
import { ProductCard } from '@/components/ProductCard';
import { Caja, Carrusel, FilaDeTarjetas } from './canvas/alPedido';
import { Slide } from './canvas/Slide';

/** Lo que ya se pidió para toda la página (lib/content.ts). */
interface ProductosDeLaPagina {
  products: readonly SkuProduct[];
  productsByCategory: ProductsByCategory;
}

/** Las tarjetas de una pieza de productos: con foto, con stock y hasta el tope elegido. */
function tarjetasDe(c: Extract<ContenidoDePieza, { tipo: 'products' }>, { products, productsByCategory }: ProductosDeLaPagina): ProductCardData[] {
  const agotado = (r: SkuProduct) => typeof r.total_stock === 'number' && r.total_stock <= 0 && c.skus.includes(r.variant?.sku ?? '');
  const tarjetas = c.categoria
    ? (productsByCategory[c.categoria] ?? [])
    : cardsFor(
        products.filter((r) => !agotado(r)),
        c.skus,
      );
  return tarjetas.filter((t) => t.image).slice(0, c.limite);
}

/**
 * El bloque sin las piezas de productos que se quedaron sin ninguno, o null si no
 * queda nada para dibujar: entonces no ocupa lugar en la página.
 */
export function canvasParaDibujar(b: BloqueCanvas, productos: ProductosDeLaPagina): Canvas | null {
  const canvas = leerCanvas(b.canvas);
  if (!canvas) return null;
  const slides = canvas.slides
    .map((s) => ({ ...s, piezas: s.piezas.filter(({ contenido: c }) => c.tipo !== 'products' || tarjetasDe(c, productos).length > 0) }))
    .filter((s) => s.piezas.length > 0 || s.fondo);
  return slides.length ? { ...canvas, slides } : null;
}

/** ¿Puede ser el hero de la página? A todo el ancho y con foto o video de fondo en todos sus slides. */
export function canvasComoHero(b: BloqueCanvas): boolean {
  const canvas = leerCanvas(b.canvas);
  return b.span.md === 12 && canvas !== null && conFotoDeFondo(canvas);
}

/**
 * «Armá tu bloque»: de 1 a 8 slides con títulos, textos, botones, fotos, videos,
 * productos y cuentas regresivas, cada pieza en su lugar de una grilla de 12
 * columnas. En celular, una debajo de la otra.
 *
 * No pide nada: los productos vienen de los pedidos únicos de la página
 * (lib/content.ts) y se dibujan con la tarjeta de la tienda. Al navegador le
 * llega sólo lo que el bloque usa: la caja con los efectos, el carrusel si hay
 * dos slides o más, el reloj si hay una cuenta regresiva.
 */
export function CanvasBlock({ block, priority, ...productos }: ProductosDeLaPagina & { block: BloqueCanvas; priority: boolean }) {
  const canvas = canvasParaDibujar(block, productos);
  if (!canvas) return null;

  const fila = ({ contenido: c, caja }: Pieza) =>
    c.tipo === 'products' && (
      <div data-productos="">
        <FilaDeTarjetas columnas={c.columnas}>
          {tarjetasDe(c, productos).map((p, i) => (
            <li key={p.key} data-despues-compu={i >= c.columnas ? '' : undefined} data-despues-celular={i >= 3 ? '' : undefined}>
              <ProductCard product={p} sizes={sizesDeFilaDeTarjetas(block.span.md, caja.w / 12, c.columnas)} variante="chica" />
            </li>
          ))}
        </FilaDeTarjetas>
      </div>
    );
  const slides = canvas.slides.map((slide, i) => (
    <Slide key={i} slide={slide} canvas={canvas} span={block.span} indice={i} prioridad={priority && i === 0} productos={fila} />
  ));
  const seMueve = seMueveSinParar(canvas);
  const varios = slides.length > 1;
  return (
    <Caja id={block.id} ancla={anclaDe(block.ancla) ?? undefined} conPausa={seMueve && !varios}>
      {varios ? (
        <Carrusel {...canvas.carrusel} conPausa={seMueve || canvas.carrusel.cada !== null}>
          {slides}
        </Carrusel>
      ) : (
        slides
      )}
    </Caja>
  );
}
