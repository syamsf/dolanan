import { execFileSync } from 'node:child_process';
import { randomBytes } from 'node:crypto';
import { existsSync, mkdirSync, writeFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const storeFile = join(homedir(), '.config', 'phone-tennis', 'release.jks');
const propsFile = join(root, 'android', 'keystore.properties');

if (existsSync(storeFile)) {
  console.error(`Keystore already exists at ${storeFile} - refusing to overwrite it.`);
  console.error('Back this file up; losing it means you cannot update installed apps.');
  process.exit(1);
}

const alphabet = 'ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz23456789';
const bytes = randomBytes(24);
let password = '';
for (const b of bytes) password += alphabet[b % alphabet.length];

mkdirSync(dirname(storeFile), { recursive: true, mode: 0o700 });
execFileSync(
  'keytool',
  [
    '-genkeypair', '-v',
    '-keystore', storeFile,
    '-alias', 'phonetennis',
    '-keyalg', 'RSA', '-keysize', '2048',
    '-validity', '10000',
    '-storepass', password,
    '-keypass', password,
    '-dname', 'CN=Phone Tennis',
  ],
  { stdio: ['ignore', 'ignore', 'inherit'] },
);

writeFileSync(
  propsFile,
  `storeFile=${storeFile}\nstorePassword=${password}\nkeyAlias=phonetennis\nkeyPassword=${password}\n`,
  { mode: 0o600 },
);

console.log(`Created release key at ${storeFile}`);
console.log(`Wrote ${propsFile}`);
console.log('Back this file up - it cannot be recreated, and updates need the same key.');
