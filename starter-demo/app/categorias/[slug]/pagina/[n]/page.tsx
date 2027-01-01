// Las páginas 2 en adelante de una categoría, guardadas como la primera
// (../../page.tsx). /pagina/1 y ?page=N los redirige el middleware (lib/urls.ts).
import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { Plp, metadatosDeCategoria } from '@/components/plp/Plp';
import { numeroDePagina, slugDe } from '@/lib/urls';

export const revalidate = 300;
export const generateStaticParams = () => [];

export async function generateMetadata({ params }: PageProps<'/categorias/[slug]/pagina/[n]'>): Promise<Metadata> {
  const { slug, n } = await params;
  const pagina = numeroDePagina(n);
  return pagina ? metadatosDeCategoria(slugDe(slug), pagina, {}) : {};
}

export default async function PaginaDeCategoria({ params }: PageProps<'/categorias/[slug]/pagina/[n]'>) {
  const { slug, n } = await params;
  const pagina = numeroDePagina(n);
  if (!pagina) notFound();
  return <Plp slug={slugDe(slug)} pagina={pagina} searchParams={{}} />;
}
