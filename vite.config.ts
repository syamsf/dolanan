import { defineConfig } from 'vitest/config';
import basicSsl from '@vitejs/plugin-basic-ssl';
import { relayPlugin } from './server/plugin.ts';
import { resolve } from 'node:path';

export default defineConfig({
  plugins: [basicSsl(), relayPlugin()],
  server: { host: true },
  build: {
    rolldownOptions: {
      input: {
        main: resolve(import.meta.dirname, 'index.html'),
        play: resolve(import.meta.dirname, 'play/index.html'),
      },
    },
  },
  test: { include: ['tests/**/*.test.ts'], environment: 'node' },
});
