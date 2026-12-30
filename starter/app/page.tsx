// Home. Si la marca armó su home en el backoffice (page blocks), se dibujan
// esos bloques; si no tiene ninguno (marca nueva), cae al banner de la marca +
// destacados. Página estática con ISR: los fetch salen con los tags/TTL de la
// spec (`home-page-blocks` 60 s, `products`…) y el webhook
// storefront/revalidate la regenera cuando se guarda algo en el backoffice.
import type { Metadata } from 'next';
import Link from 'next/link';
import { hermes } from '@/lib/hermes';
import { getBrand } from '@/lib/brand';
import { cardFromListado } from '@/lib/catalog';
import { categoryProductsForBlocks, getHomeBlocks, productsForBlocks } from '@/lib/content';
import { organizacionJsonLd, sitioJsonLd } from '@/lib/jsonld';
import { ROUTES } from '@/lib/links';
import { metadatos, origenCanonico } from '@/lib/seo';
import { JsonLd } from '@/components/JsonLd';
import { ProductGrid } from '@/components/ProductCard';
import { PageBlocks } from '@/components/blocks/PageBlocks';

const DESTACADOS = 8;

export async function generateMetadata(): Promise<Metadata> {
  const brand = await getBrand();
  return metadatos({ ruta: '/', titulo: brand.name, descripcion: `Tienda online de ${brand.name}` });
}

/** La marca (Organization, con sus redes) y el sitio, para los buscadores. */
async function DatosDeLaMarca() {
  const origen = origenCanonico();
  const [brand, footer] = await Promise.all([
    getBrand(),
    hermes.api.GET('/api/v2/settings/footer').catch(() => null),
  ]);
  const b = footer?.data.brand;
  return (
    <>
      <JsonLd
        datos={organizacionJsonLd({
          nombre: brand.name,
          origen,
          logo: brand.logo,
          telefono: b?.phone,
          redes: [b?.instagram, b?.facebook],
        })}
      />
      <JsonLd datos={sitioJsonLd(brand.name, origen)} />
    </>
  );
}

export default async function Home() {
  const [page, brand] = await Promise.all([getHomeBlocks(), getBrand()]);
  if (page.blocks.length) {
    const [products, productsByCategory] = await Promise.all([productsForBlocks(page), categoryProductsForBlocks(page)]);
    return (
      <>
        <DatosDeLaMarca />
        {/* El h1 de la home: los bloques del backoffice traen h2. */}
        <h1 className="sr-only">{brand.name}</h1>
        <PageBlocks page={page} products={products} productsByCategory={productsByCategory} />
      </>
    );
  }
  return (
    <>
      <DatosDeLaMarca />
      <HomeSinBloques nombre={brand.name} />
    </>
  );
}

async function HomeSinBloques({ nombre }: { nombre: string }) {
  const [listado, cats] = await Promise.all([
    // Sin orden explícito, el listado viene en el orden "destacados" de la marca.
    hermes.catalog.products({ page_number: 1 }).catch((e) => {
      console.error('[hermes] productos de la home:', e);
      return null;
    }),
    hermes.catalog.categories().catch(() => null),
  ]);
  const primera = cats?.categories.find((c) => c.slug);
  const productos = (listado?.items ?? []).slice(0, DESTACADOS).map(cardFromListado);

  return (
    <div className="space-y-14">
      {process.env.NODE_ENV === 'development' && (
        // Sólo en desarrollo (`hermes dev`): en producción no se muestra.
        <p role="note" className="rounded-brand border border-dashed border-border px-4 py-2 text-sm text-muted-fg">
          Esta es la home de ejemplo: cargá la tuya desde el admin (Contenido › Página de inicio).
        </p>
      )}
      <section className="flex min-h-[340px] flex-col items-start justify-center gap-5 rounded-brand bg-primary px-8 py-14 text-primary-fg md:px-14">
        <p className="text-sm uppercase tracking-widest opacity-80">Nueva temporada</p>
        <h1 className="max-w-xl text-4xl font-semibold md:text-5xl">{nombre}</h1>
        <p className="max-w-md opacity-90">Descubrí lo nuevo y comprá online con envío a todo el país.</p>
        {primera && (
          <Link
            href={ROUTES.category(primera.slug!)}
            className="inline-flex h-11 items-center rounded-brand bg-primary-fg px-6 text-sm font-medium text-primary"
          >
            Ver {primera.name}
          </Link>
        )}
      </section>

      <section>
        <div className="mb-6 flex items-end justify-between">
          <h2 className="text-2xl font-semibold">Destacados</h2>
          {primera && (
            <Link href={ROUTES.category(primera.slug!)} className="text-sm underline">
              Ver todo
            </Link>
          )}
        </div>
        <ProductGrid products={productos} />
      </section>
    </div>
  );
}
