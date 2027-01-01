import type { NextConfig } from 'next';
import { reglasDeHeaders } from './lib/security-headers';

const nextConfig: NextConfig = {
  // Las fotos las achica el CDN de Hermes (`@hermesecommerce/storefront/fotos`),
  // no el optimizador de Next: andan igual en Vercel, Cloudflare o un server.
  images: { unoptimized: true },
  // `next dev` no le agrega su bloque a AGENTS.md: la guía de la tienda ya está ahí.
  agentRules: false,
  // La raíz es esta carpeta (evita que Next adivine otra si hay lockfiles más arriba).
  turbopack: { root: __dirname },
  // nosniff, Referrer-Policy, X-Frame-Options y la CSP (en Report-Only por
  // defecto): ver lib/security-headers.ts y el README. Las vistas previas
  // de los editores (/home/preview y /categoria/preview) llevan los suyos:
  // embebibles sólo desde el admin de Hermes.
  async headers() {
    return reglasDeHeaders();
  },
  // La barra final la saca middleware.ts, junto con el resto de la
  // normalización de la URL: así es UNA redirección y no dos encadenadas.
  skipTrailingSlashRedirect: true,
  async rewrites() {
    return [
      // Favicon genérico (app/icon.svg; cambialo por el de tu marca). Los
      // navegadores que igual piden /favicon.ico reciben el mismo SVG, sin 404.
      { source: '/favicon.ico', destination: '/icon.svg' },
    ];
  },
};

export default nextConfig;
