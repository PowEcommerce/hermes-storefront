# Guía para agentes

Tienda de Hermes: Next.js (App Router) y `@hermesecommerce/storefront`. Cómo está
armada, página por página: [`README.md`](./README.md). Antes de dar algo por
terminado: `npm run typecheck && npm run lint && npm test`.

La documentación de Next de esta versión está en `node_modules/next/dist/docs/`:
mirala antes de escribir código de Next de memoria.

## Fotos

- Toda foto de Hermes va con `fotoProps(url, uso, sizes)` de
  `@hermesecommerce/storefront/fotos`. `uso` es `miniatura`, `tarjeta`, `ficha` o
  `banner`; `sizes` sale de `lib/fotos.ts` y es lo que mide la caja en la pantalla.
- **No inventes tamaños**: ni otro ancho, ni otra calidad, ni un
  `/cdn-cgi/image/width=…` escrito a mano, ni `next/image`. Cada combinación de
  foto, ancho y calidad se factura todos los meses, por cada foto del catálogo. Si
  ninguno queda justo, usá el uso más parecido.
- `npm run lint` marca una foto suelta (`<img src={p.image}>`) y dice qué usar. No
  apagues la regla (`hermes/foto-achicada`): corregí la foto.
- Si cambiás una grilla (columnas, márgenes), actualizá su línea en `lib/fotos.ts`.
- Conservá `alt`, `loading` y `fetchPriority`: sólo la primera foto de la página
  carga con prioridad.
