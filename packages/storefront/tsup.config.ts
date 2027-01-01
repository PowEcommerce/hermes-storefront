import { defineConfig } from 'tsup';

export default defineConfig({
  entry: ['src/index.ts', 'src/next.ts', 'src/content.ts', 'src/search.ts', 'src/gopersonal.ts', 'src/gtm.ts', 'src/navigation.ts', 'src/opennext.ts', 'src/fotos.ts', 'src/eslint.ts'],
  format: ['esm', 'cjs'],
  dts: true,
  clean: true,
  sourcemap: true,
  target: 'es2022',
  platform: 'neutral',
  // `next` y `react` son peerDependencies opcionales: nunca se empaquetan.
  external: ['node:crypto', 'next', 'next/cache', 'react'],
});
