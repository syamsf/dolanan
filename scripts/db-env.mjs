// Creates docker/.env from docker/.env.example with a random password, once. Prints no secret.
import { randomBytes } from 'node:crypto';
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const dir = join(dirname(fileURLToPath(import.meta.url)), '..', 'docker');
const target = join(dir, '.env');
if (existsSync(target)) {
  console.log('docker/.env already exists: kept');
} else {
  const password = randomBytes(24).toString('base64url');
  const text = readFileSync(join(dir, '.env.example'), 'utf8').replace(/^POSTGRES_PASSWORD=.*$/m, `POSTGRES_PASSWORD=${password}`);
  writeFileSync(target, text, { mode: 0o600 });
  console.log('docker/.env created with a random password');
}
