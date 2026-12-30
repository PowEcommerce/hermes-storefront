import type { Metadata } from 'next';
import { CarritoPorLink } from '@/components/CarritoPorLink';
import { destinoDelLink } from '@/lib/carrito-por-link';

export const metadata: Metadata = { title: 'Tu carrito', robots: { index: false } };

/** Los links de recupero llegan acá con su token en una cookie (`redirigirAlRecupero`). */
export default async function RecuperarCarritoPage({ searchParams }: PageProps<'/carrito/recuperar'>) {
  return <CarritoPorLink recupero destino={destinoDelLink(await searchParams)} />;
}
