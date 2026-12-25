import { defineConfig } from 'vitest/config';
import { peoplePlugin } from './server/people.ts';
import { relayPlugin } from './server/plugin.ts';

export default defineConfig({
  plugins: [relayPlugin(), peoplePlugin()],
  server: {
    host: true,
    fs: {
      // The dev server is reachable from the LAN (phones join over Wi-Fi), and it serves any file in
      // the project. Keep Vite's default blocklist (this option replaces it) and add the Android
      // project, which holds the release-signing passwords (android/keystore.properties), plus any
      // keystore file wherever it is, the saved calibration runs (player name and motion data) and the
      // database setup. The
      // APK download is served by our own route, not from here.
      deny: [
        '.env',
        '.env.*',
        '*.{crt,pem,key,p12,pfx,cer,der}',
        '.npmrc',
        '.yarnrc.yml',
        '**/.git/**',
        '**/android/**',
        '*.{jks,keystore}',
        '**/calibration/**',
        '**/docker/**', // the database password (docker/.env) and its setup
      ],
    },
  },
  // `npm start`: the built game, at the address the phones know.
  preview: { host: true, port: 5173, strictPort: true },
  build: {
    // three.js alone is ~600 kB minified (about 150 kB gzipped) and can't be split further; it loads
    // once from the laptop over the LAN, so the default 500 kB warning limit isn't useful here.
    // The physics engine, a few MB, comes on its own and only once bowling is picked.
    chunkSizeWarningLimit: 4600,
  },
  test: { include: ['tests/**/*.test.ts'], environment: 'node' },
});
