'use client';
import { useEffect, useRef, useState } from 'react';
import { esperarSegundaFoto, fotoProps } from '@hermesecommerce/storefront/fotos';

/**
 * La segunda foto de la tarjeta, la del hover. No le quita la red a las que se
 * ven: se pide cuando ya bajaron, o al pasar el mouse. En celular no se pide.
 */
export function SegundaFoto({ src, sizes, className }: { src: string; /** Lo que mide, como la primera. */ sizes: string; className: string }) {
  const foto = useRef<HTMLImageElement>(null);
  const [pedir, setPedir] = useState(false);
  useEffect(() => esperarSegundaFoto(foto.current!, () => setPedir(true)), []);

  return <img ref={foto} {...(pedir ? fotoProps(src, 'tarjeta', sizes) : {})} alt="" className={className} loading="lazy" decoding="async" fetchPriority="low" />;
}
