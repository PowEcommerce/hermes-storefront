import type { Metadata } from 'next';
import { CarritoPorLink } from '@/components/CarritoPorLink';
import { destinoDelLink } from '@/lib/carrito-por-link';

export const metadata: Metadata = { title: 'Tu carrito', robots: { index: false } };

/** `?items=501:1,502:2` o `?skus=…`: el carrito lo pide el navegador, este GET no toca nada. */
export default async function ArmarCarritoPage({ searchParams }: PageProps<'/carrito/armar'>) {
  const query = await searchParams;
  const texto = (k: string) => [query[k] ?? []].flat().join(',');
  return <CarritoPorLink items={texto('items')} skus={texto('skus')} destino={destinoDelLink(query)} />;
}
