import type { Metadata } from 'next';
import { Plp, metadatosDeCategoria } from '@/components/plp/Plp';
import { slugDe } from '@/lib/urls';

export async function generateMetadata({ params, searchParams }: PageProps<'/categorias/[slug]'>): Promise<Metadata> {
  return metadatosDeCategoria(slugDe((await params).slug), 1, await searchParams);
}

export default async function CategoriaPage({ params, searchParams }: PageProps<'/categorias/[slug]'>) {
  return <Plp slug={slugDe((await params).slug)} pagina={1} searchParams={await searchParams} />;
}
