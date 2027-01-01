import type { Metadata } from 'next';
import type { CSSProperties } from 'react';
import { Schibsted_Grotesk } from 'next/font/google';
import { LinkClickGuard, NavigationProgress } from '@hermesecommerce/storefront/navigation';
import { getBrand } from '@/lib/brand';
import { getGoPersonal } from '@/lib/gopersonal';
import { getNavigationProgress } from '@/lib/navigation-progress';
import { GoPersonal } from '@/components/GoPersonal';
import { GoogleTagManager } from '@/components/GoogleTagManager';
import { MarcaDeFalla } from '@/components/MarcaDeFalla';
import { RespaldoDeFotos } from '@/components/RespaldoDeFotos';
import { Header } from '@/components/header/Header';
import { Footer } from '@/components/Footer';
import { ScrollTop } from '@/components/ScrollTop';
import './globals.css';

// Tipografía de la demo: Schibsted Grotesk (Google Fonts, licencia OFL). Next
// la baja en el build y la sirve desde la tienda (sin pedidos a Google). Si
// la marca tiene su propia fuente en storefront/config, esa gana (--brand-font).
const display = Schibsted_Grotesk({
  weight: ['400', '500', '600', '700'],
  subsets: ['latin'],
  display: 'swap',
  variable: '--font-display',
});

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
    <html lang="es-AR" style={style} className={display.variable}>
      <head>
        {/* La fuente de la marca (storefront/config → checkout.config.fuente) */}
        {brand.fontCss && <link rel="stylesheet" href={brand.fontCss} />}
      </head>
      <body className="flex min-h-screen flex-col antialiased">
        {/* Google Tag Manager: sólo si la marca tiene un contenedor (lib/gtm.ts). */}
        <GoogleTagManager />
        {/* Que el hosting no guarde una página armada con la API fallando. */}
        <MarcaDeFalla />
        {/* Barra de carga al navegar (se maneja en Hermes: lib/navigation-progress.ts), y que
            mover apenas el mouse no pierda el click. */}
        <NavigationProgress {...barra} />
        <LinkClickGuard />
        <RespaldoDeFotos />
        <a href="#contenido" className="sr-only focus:not-sr-only focus:fixed focus:top-2 focus:left-2 focus:z-[2000] focus:bg-bg focus:p-3">
          Saltar al contenido
        </a>
        <Header brand={brand} />
        <main id="contenido" className="w-full flex-1">
          {children}
        </main>
        <Footer brand={brand} />
        <ScrollTop />
        {/* Go Personal (app del App Store): sólo con la app prendida y el client id cargado. */}
        {gp.sdkEnabled && gp.clientId && <GoPersonal clientId={gp.clientId} />}
      </body>
    </html>
  );
}
