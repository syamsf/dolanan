import { defineConfig } from 'vitest/config';
import { relayPlugin } from './server/plugin.ts';

export default defineConfig({
  plugins: [relayPlugin()],
  server: { host: true },
  build: {
    // three.js alone is ~600 kB minified (about 150 kB gzipped) and can't be split further; it loads
    // once from the laptop over the LAN, so the default 500 kB warning limit isn't useful here.
    chunkSizeWarningLimit: 700,
  },
  test: { include: ['tests/**/*.test.ts'], environment: 'node' },
});
