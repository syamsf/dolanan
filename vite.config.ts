import { defineConfig } from 'vitest/config';
import basicSsl from '@vitejs/plugin-basic-ssl';
import { relayPlugin } from './server/plugin.ts';
import { resolve } from 'node:path';

export default defineConfig({
  plugins: [basicSsl(), relayPlugin()],
  server: { host: true },
  build: {
    // three.js alone is ~600 kB minified (about 150 kB gzipped) and can't be split further; it loads
    // once from the laptop over the LAN, so the default 500 kB warning limit isn't useful here.
    chunkSizeWarningLimit: 700,
    rolldownOptions: {
      input: {
        main: resolve(import.meta.dirname, 'index.html'),
        play: resolve(import.meta.dirname, 'play/index.html'),
      },
    },
  },
  test: { include: ['tests/**/*.test.ts'], environment: 'node' },
});
