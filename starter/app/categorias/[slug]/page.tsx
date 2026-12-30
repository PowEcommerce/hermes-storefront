import type { Metadata } from 'next';
import { Plp, metadatosDeCategoria } from '@/components/plp/Plp';

export async function generateMetadata({ params, searchParams }: PageProps<'/categorias/[slug]'>): Promise<Metadata> {
  return metadatosDeCategoria((await params).slug, 1, await searchParams);
}

export default async function CategoriaPage({ params, searchParams }: PageProps<'/categorias/[slug]'>) {
  return <Plp slug={(await params).slug} pagina={1} searchParams={await searchParams} />;
}
