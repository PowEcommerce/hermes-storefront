import Link from 'next/link';
import { fotoProps } from '@hermesecommerce/storefront/fotos';
import type { ProductCardData } from '@/lib/catalog';
import { SIZES } from '@/lib/fotos';
import { ROUTES } from '@/lib/links';
import { SegundaFoto } from './SegundaFoto';

export function ProductGrid({ products, sizes }: { products: ProductCardData[]; sizes?: string }) {
  if (!products.length) return <p className="py-10 text-center text-muted-fg">No hay productos para mostrar.</p>;
  return (
    <ul className="grid grid-cols-2 gap-x-4 gap-y-8 md:grid-cols-4">
      {products.map((p) => (
        <li key={p.key} data-variante={p.variantId ?? undefined}>
          <ProductCard product={p} sizes={sizes} />
        </li>
      ))}
    </ul>
  );
}

export function ProductCard({
  product: p,
  sizes = SIZES.grilla,
}: {
  product: ProductCardData;
  /** Lo que mide la foto donde va la tarjeta (lib/fotos.ts). */
  sizes?: string;
}) {
  return (
    <Link href={ROUTES.product(p.slug)} className="group block">
      <div className="relative aspect-[3/4] overflow-hidden rounded-brand bg-muted">
        {p.image && (
          <img {...fotoProps(p.image, 'tarjeta', sizes)} alt={p.title} loading="lazy" className="absolute inset-0 h-full w-full object-cover" />
        )}
        {p.imageHover && (
          <SegundaFoto
            src={p.imageHover}
            sizes={sizes}
            className="absolute inset-0 h-full w-full object-cover opacity-0 transition-opacity group-hover:opacity-100"
          />
        )}
      </div>
      <div className="mt-3 space-y-1 text-sm">
        <p className="line-clamp-2">{p.title}</p>
        <p>
          <span className="font-medium">{p.price}</span>
          {p.compareAt && <span className="ml-2 text-muted-fg line-through">{p.compareAt}</span>}
        </p>
        {p.colors.length > 1 && (
          <p className="flex gap-1" aria-label={`Colores: ${p.colors.map((c) => c.name).join(', ')}`}>
            {p.colors.map((c) => (
              <span key={c.hex + c.name} className="h-3 w-3 rounded-full border border-border" style={{ background: c.hex }} />
            ))}
          </p>
        )}
      </div>
    </Link>
  );
}
