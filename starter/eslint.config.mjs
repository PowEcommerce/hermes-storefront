import { defineConfig, globalIgnores } from 'eslint/config';
import nextVitals from 'eslint-config-next/core-web-vitals';
import nextTs from 'eslint-config-next/typescript';
import { reglasDeFotos } from '@hermesecommerce/storefront/eslint';

export default defineConfig([
  ...nextVitals,
  ...nextTs,
  // Una foto de Hermes sin achicar es un error (README, «Fotos»).
  reglasDeFotos,
  {
    rules: {
      // Las fotos las achica el CDN de Hermes y se muestran con <img> (ver next.config.ts).
      '@next/next/no-img-element': 'off',
    },
  },
  globalIgnores(['.next/**', 'out/**', 'build/**', 'next-env.d.ts']),
]);
