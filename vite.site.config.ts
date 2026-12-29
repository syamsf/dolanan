import { defineConfig } from 'vite';

/** The public site's server and all it needs, in one file for Node: `npm run build:site`. */
export default defineConfig({
  publicDir: false,
  ssr: { noExternal: true, target: 'node' },
  build: {
    ssr: 'server/site-main.ts', outDir: 'dist-site', emptyOutDir: true, target: 'node24', minify: false,
    rolldownOptions: {
      external: ['pg-native', 'bufferutil', 'utf-8-validate', 'vite', 'cloudflare:sockets'], // asked for only if they are there
      output: { entryFileNames: 'site.js', codeSplitting: false },
    },
  },
});
