'use client';
import { useEffect } from 'react';
import { respaldarFotos } from '@hermesecommerce/storefront/fotos';

/** Si el CDN no puede achicar una foto, se muestra la original. Va una sola vez, en el layout. */
export function RespaldoDeFotos() {
  useEffect(() => respaldarFotos(), []);
  return null;
}
