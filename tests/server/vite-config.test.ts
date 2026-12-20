import { describe, it, expect } from 'vitest';
import { createServer, type UserConfig } from 'vite';
import { mkdtempSync, mkdirSync, writeFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import type { AddressInfo } from 'node:net';
import config from '../../vite.config';

const deny = (config as UserConfig).server?.fs?.deny ?? [];

describe('vite.config server.fs.deny', () => {
  it('lists the calibration folder', () => {
    expect(deny).toContain('**/calibration/**');
  });

  it('lists the docker folder, which holds the database password', () => {
    expect(deny).toContain('**/docker/**');
  });

  it('does not serve the database settings over HTTP', async () => {
    const root = mkdtempSync(join(tmpdir(), 'pt-deny-'));
    mkdirSync(join(root, 'docker'));
    writeFileSync(join(root, 'docker', '.env'), 'POSTGRES_PASSWORD=secret');
    writeFileSync(join(root, 'docker', 'compose.yaml'), 'services: {}');
    const s = await createServer({ configFile: false, logLevel: 'silent', root, server: { host: '127.0.0.1', port: 0, fs: { deny } } });
    await s.listen();
    try {
      const port = (s.httpServer!.address() as AddressInfo).port;
      for (const path of ['/docker/.env', '/docker/compose.yaml']) {
        const res = await fetch(`http://127.0.0.1:${port}${path}`);
        expect(res.status, path).toBe(403);
        expect(await res.text()).not.toContain('secret');
      }
    } finally {
      await s.close();
      rmSync(root, { recursive: true, force: true });
    }
  });

  it('does not serve saved calibration files over HTTP, while other root files still are', async () => {
    const root = mkdtempSync(join(tmpdir(), 'pt-deny-'));
    mkdirSync(join(root, 'calibration'));
    writeFileSync(join(root, 'calibration', 'tennis-20261220-070509.json'), '{"phone":"Ann"}');
    writeFileSync(join(root, 'other.json'), '{"ok":true}');
    const s = await createServer({ configFile: false, logLevel: 'silent', root, server: { host: '127.0.0.1', port: 0, fs: { deny } } });
    await s.listen();
    try {
      const port = (s.httpServer!.address() as AddressInfo).port;
      const ok = await fetch(`http://127.0.0.1:${port}/other.json`);
      expect(ok.status).toBe(200);
      const res = await fetch(`http://127.0.0.1:${port}/calibration/tennis-20261220-070509.json`);
      expect(res.status).toBe(403);
      expect(await res.text()).not.toContain('Ann');
    } finally {
      await s.close();
      rmSync(root, { recursive: true, force: true });
    }
  });
});
