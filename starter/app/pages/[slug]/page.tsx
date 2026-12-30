// Landings armadas en el backoffice, en /pages/<slug>: la misma URL que ya
// usan las marcas (y que enlazan sus propios bloques), así una marca que se
// muda a esta tienda conserva el SEO y los links sin redirects.
// Datos con tags `landings` + `landing-<slug>` (purgados al guardar).
import type { Metadata } from 'next';
import { redirect } from 'next/navigation';
import { categoryProductsForBlocks, destinoDeLanding, getLanding, productsForBlocks } from '@/lib/content';
import { ROUTES } from '@/lib/links';
import { noEncontrada, probarEnMinusculas } from '@/lib/no-encontrada';
import { metadatos } from '@/lib/seo';
import { slugDe } from '@/lib/urls';
import { PageBlocks } from '@/components/blocks/PageBlocks';

/** Lo que tarda, como mucho, en verse un cambio si se pierde la purga. */
export const revalidate = 60;

/**
 * Ninguna se arma en el build: una que falle lo cortaría entero. Cada una se
 * guarda en su primera visita; sin esta función, la página sería dinámica.
 */
export const generateStaticParams = () => [];

export async function generateMetadata({ params }: PageProps<'/pages/[slug]'>): Promise<Metadata> {
  const slug = slugDe((await params).slug);
  const l = await getLanding(slug).catch(() => null);
  if (!l || 'redirect' in l) return { title: slug };
  return metadatos({
    ruta: ROUTES.landing(l.slug || slug),
    titulo: l.seo_title || l.title || slug,
    descripcion: l.seo_description,
    imagen: l.seo_image,
  });
}

export default async function LandingPage({ params }: PageProps<'/pages/[slug]'>) {
  const slug = slugDe((await params).slug);
  // Un 5xx se tira (error.tsx) para no cachear un "no existe" falso. Sin
  // `searchParams`: leerlos volvería dinámica esta página, que sale de la caché.
  const landing = await getLanding(slug);
  const destino = destinoDeLanding(landing, slug);
  // Temporal: la landing puede volver a publicarse.
  if (destino) redirect(destino);
  if (!landing || 'redirect' in landing) {
    await probarEnMinusculas(slug, async (s) => Boolean(await getLanding(s)), ROUTES.landing);
    return noEncontrada(ROUTES.landing(slug));
  }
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
