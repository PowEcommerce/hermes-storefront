'use client';
// El JS y el CSS de los looks se bajan sólo en las páginas que tienen un «Shop
// the Look» (ver canvas/alPedido.tsx). Se siguen dibujando en el servidor.
import dynamic from 'next/dynamic';

export const Looks = dynamic(() => import('./Looks'));
