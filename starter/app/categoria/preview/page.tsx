// Vista previa del editor de categorías del admin de Hermes (Administrador de
// Contenidos › Categorías). El admin la abre en un iframe:
//
//   /categoria/preview?category_preview_token=<token>&client=<marca>&categoria=<id>&v=<n>
//
// Dibuja la categoría ENTERA, con sus productos, y el borrador del diseño en
// lugar de los bloques publicados. Dinámica, sin caché, `noindex` y embebible
// sólo desde el admin, como la de la home (app/home/preview).
import type { Metadata } from 'next';
import { getPreviewDeCategoria } from '@/lib/content';
import { detalleDeError } from '@/lib/errors';
import { tokenDeVersion } from '@/lib/preview';
import { tiposQueDibuja } from '@/components/blocks/PageBlocks';
import { PuenteDelEditor } from '@/components/blocks/PuenteDelEditor';
import { Plp } from '@/components/plp/Plp';

export const dynamic = 'force-dynamic';

export const metadata: Metadata = {
  title: 'Vista previa',
  robots: { index: false, follow: false },
};

export default async function VistaPreviaDeCategoria({ searchParams }: PageProps<'/categoria/preview'>) {
  const token = tokenDeVersion((await searchParams).category_preview_token);
  return (
    <>
      {await categoriaOAviso(token)}
      {/* En todas las cargas, también con un aviso: el editor lo espera. */}
      <PuenteDelEditor bloques={tiposQueDibuja()} porIndice />
    </>
  );
}

async function categoriaOAviso(token: string | undefined) {
  if (!token) return <Aviso titulo="Vista previa no disponible" texto="Abrila desde el editor de categorías." />;
  let borrador: Awaited<ReturnType<typeof getPreviewDeCategoria>>;
  try {
    borrador = await getPreviewDeCategoria(token);
  } catch (e) {
    console.error('[hermes] vista previa de la categoría:', detalleDeError(e));
    return <Aviso titulo="No se pudo cargar la vista previa" texto="Probá recargar en unos segundos." />;
  }
  if (!borrador) return <Aviso titulo="La vista previa venció" texto="Hacé un cambio en el editor para generar una nueva." />;
  return <Plp slug={borrador.slug} pagina={1} searchParams={{}} borrador={borrador.franja} />;
}

function Aviso({ titulo, texto }: { titulo: string; texto: string }) {
  return (
    <div className="flex min-h-[50vh] flex-col items-center justify-center gap-2 px-4 py-24 text-center">
      <h1 className="text-2xl font-semibold">{titulo}</h1>
      <p className="text-muted-fg">{texto}</p>
    </div>
  );
}
