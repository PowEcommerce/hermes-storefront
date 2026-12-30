// La categoría sin filtros: se guarda en su primera visita y se renueva sola con
// la purga. No lee `searchParams` (la volverían dinámica): una URL con filtros u
// orden la dibuja app/categorias-con-filtros, sin que cambie la dirección
// (middleware.ts).
import type { Metadata } from 'next';
import { Plp, metadatosDeCategoria } from '@/components/plp/Plp';
import { slugDe } from '@/lib/urls';

/** Lo que tarda, como mucho, en verse un cambio si se pierde la purga. */
export const revalidate = 300;

/** Ninguna se arma en el build. Sin esta función, la página sería dinámica. */
export const generateStaticParams = () => [];

export async function generateMetadata({ params }: PageProps<'/categorias/[slug]'>): Promise<Metadata> {
  return metadatosDeCategoria(slugDe((await params).slug), 1, {});
}

export default async function CategoriaPage({ params }: PageProps<'/categorias/[slug]'>) {
  return <Plp slug={slugDe((await params).slug)} pagina={1} searchParams={{}} />;
}
