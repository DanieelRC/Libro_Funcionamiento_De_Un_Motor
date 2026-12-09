import { defineConfig } from 'vite';
import { viteSingleFile } from 'vite-plugin-singlefile';

// RNF-10: un index.html autocontenido; content/ se copia tal cual desde public/.
export default defineConfig({
  base: './',
  plugins: [viteSingleFile()],
  build: { target: 'es2022', assetsInlineLimit: 100_000_000, chunkSizeWarningLimit: 4000 },
});
