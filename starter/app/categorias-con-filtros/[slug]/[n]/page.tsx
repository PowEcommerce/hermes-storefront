// Una categoría con filtros u orden en la URL: la misma página, armada en cada
// visita. Nadie ve esta dirección: `/categorias/jeans?color=AZUL` llega acá desde
// el middleware (`rutaConFiltros`), y pedida directo redirige a la de siempre.
import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { Plp, metadatosDeCategoria } from '@/components/plp/Plp';
import { numeroDePagina, slugDe } from '@/lib/urls';

type Props = PageProps<'/categorias-con-filtros/[slug]/[n]'>;

export async function generateMetadata({ params, searchParams }: Props): Promise<Metadata> {
  const { slug, n } = await params;
  const pagina = numeroDePagina(n);
  return pagina ? metadatosDeCategoria(slugDe(slug), pagina, await searchParams) : {};
}

export default async function CategoriaConFiltros({ params, searchParams }: Props) {
  const { slug, n } = await params;
  const pagina = numeroDePagina(n);
  if (!pagina) notFound();
  return <Plp slug={slugDe(slug)} pagina={pagina} searchParams={await searchParams} />;
}
