// El link «Completar compra» de los mails de pedido rechazado o cancelado. El
// número de pedido solo no alcanza: vale el token firmado (`r`).
import { redirigirAlRecupero } from '@/lib/carrito-por-link';

export const dynamic = 'force-dynamic';

export const GET = (req: Request) => redirigirAlRecupero(req, 'pedido');
