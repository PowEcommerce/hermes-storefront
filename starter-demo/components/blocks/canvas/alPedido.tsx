'use client';
// Lo del bloque que corre en el navegador, cargado sólo si la página lo usa:
// `PageBlocks` está en todas las homes y landings, y un componente de cliente
// importado directo viajaría (con su CSS) también a las que no tienen un «Armá
// tu bloque». Se siguen dibujando en el servidor.
import dynamic from 'next/dynamic';

export const Caja = dynamic(() => import('./Caja'));
export const Carrusel = dynamic(() => import('./Carrusel'));
export const CuentaRegresiva = dynamic(() => import('./CuentaRegresiva'));
export const FilaDeTarjetas = dynamic(() => import('./FilaDeTarjetas'));
