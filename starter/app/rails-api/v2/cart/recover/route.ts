// El link «Recuperar carrito» de los mails, del CRM y de las integraciones.
import { redirigirAlRecupero } from '@/lib/carrito-por-link';

export const dynamic = 'force-dynamic';

export const GET = (req: Request) => redirigirAlRecupero(req, 'carrito');
