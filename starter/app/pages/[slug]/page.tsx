// Landings armadas en el backoffice, en /pages/<slug>: la misma URL que ya
// usan las marcas (y que enlazan sus propios bloques), así una marca que se
// muda a esta tienda conserva el SEO y los links sin redirects.
// Datos con tags `landings` + `landing-<slug>` (purgados al guardar).
import type { Metadata } from 'next';
import { hermes } from '@/lib/hermes';
import { categoryProductsForBlocks, getLanding, productsForBlocks } from '@/lib/content';
import { ROUTES } from '@/lib/links';
import { noEncontrada } from '@/lib/no-encontrada';
import { metadatos } from '@/lib/seo';
import { PageBlocks } from '@/components/blocks/PageBlocks';

/** Las landings publicadas se prerenderizan (son pocas); una nueva se genera al primer pedido. */
export async function generateStaticParams() {
  try {
    const { landings } = await hermes.content.landings();
    return landings.filter((l) => l.slug).map((l) => ({ slug: l.slug! }));
  } catch (e) {
    console.error('[hermes] landings:', e);
    return [];
  }
}

export async function generateMetadata({ params }: PageProps<'/pages/[slug]'>): Promise<Metadata> {
  const { slug } = await params;
  const l = await getLanding(slug).catch(() => null);
  if (!l) return { title: slug };
  return metadatos({
    ruta: ROUTES.landing(slug),
    titulo: l.seo_title || l.title || slug,
    descripcion: l.seo_description,
    imagen: l.seo_image,
  });
}

export default async function LandingPage({ params }: PageProps<'/pages/[slug]'>) {
  const { slug } = await params;
  // Un 5xx se tira (error.tsx) para no cachear un "no existe" falso. Sin
  // `searchParams`: leerlos volvería dinámica esta página, que sale de la caché.
  const landing = await getLanding(slug);
  if (!landing) return noEncontrada(ROUTES.landing(slug));
  const [products, productsByCategory] = await Promise.all([
    productsForBlocks(landing.blocks),
    categoryProductsForBlocks(landing.blocks),
  ]);
  return (
    <div className="space-y-8">
      {landing.title && <h1 className="sr-only">{landing.title}</h1>}
      <PageBlocks page={landing.blocks} products={products} productsByCategory={productsByCategory} />
    </div>
  );
}
