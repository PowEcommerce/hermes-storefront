import type { Metadata } from 'next';
import type { CSSProperties } from 'react';
import { LinkClickGuard, NavigationProgress } from '@hermesecommerce/storefront/navigation';
import { getBrand } from '@/lib/brand';
import { getGoPersonal } from '@/lib/gopersonal';
import { getNavigationProgress } from '@/lib/navigation-progress';
import { GoPersonal } from '@/components/GoPersonal';
import { GoogleTagManager } from '@/components/GoogleTagManager';
import { MarcaDeFalla } from '@/components/MarcaDeFalla';
import { RespaldoDeFotos } from '@/components/RespaldoDeFotos';
import { Header } from '@/components/Header';
import './globals.css';

export async function generateMetadata(): Promise<Metadata> {
  const brand = await getBrand();
  return {
    // Para las páginas que no van a los buscadores (carrito, cuenta…). Las demás
    // arman lo suyo, canonical y Open Graph incluidos, con lib/seo.ts.
    title: { default: brand.name, template: `%s | ${brand.name}` },
  };
}

export default async function RootLayout({ children }: { children: React.ReactNode }) {
  const brand = await getBrand();
  const gp = await getGoPersonal();
  const barra = await getNavigationProgress();
  const style = {
    ...brand.cssVars,
    ...(brand.fontFamily ? { '--brand-font': brand.fontFamily } : {}),
  } as CSSProperties;

  return (
    <html lang="es-AR" style={style}>
      <head>
        {/* La fuente de la marca (storefront/config → checkout.config.fuente) */}
        {brand.fontCss && <link rel="stylesheet" href={brand.fontCss} />}
      </head>
      <body className="flex min-h-screen flex-col font-sans antialiased">
        {/* Google Tag Manager: sólo si la marca tiene un contenedor (lib/gtm.ts). */}
        <GoogleTagManager />
        {/* Que el hosting no guarde una página armada con la API fallando. */}
        <MarcaDeFalla />
        {/* Barra de carga al navegar (se maneja en Hermes: lib/navigation-progress.ts), y que
            mover apenas el mouse no pierda el click. */}
        <NavigationProgress {...barra} />
        <LinkClickGuard />
        <RespaldoDeFotos />
        <Header brand={brand} />
        <main className="mx-auto w-full max-w-6xl flex-1 px-4 py-8">{children}</main>
        <footer className="border-t border-border py-8 text-center text-xs text-muted-fg">
          {brand.name} · Hecho con Hermes
        </footer>
        {/* Go Personal (app del App Store): sólo con la app prendida y el client id cargado. */}
        {gp.sdkEnabled && gp.clientId && <GoPersonal clientId={gp.clientId} />}
      </body>
    </html>
  );
}
