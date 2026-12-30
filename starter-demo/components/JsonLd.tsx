import { serializar } from '@/lib/jsonld';

/** Datos estructurados en el HTML inicial. `null` no dibuja nada. */
export function JsonLd({ datos }: { datos: Record<string, unknown> | null }) {
  if (!datos) return null;
  return <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: serializar(datos) }} />;
}
