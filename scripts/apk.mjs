import { spawnSync } from 'node:child_process';
import { copyFileSync, existsSync, mkdirSync, readFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { findJdk } from './jdk.mjs';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const androidDir = join(root, 'android');
const propsFile = join(androidDir, 'keystore.properties');

function fail(msg) {
  console.error(msg);
  process.exit(1);
}

const NO_KEY = 'No signing key — run npm run apk:keygen first';

if (!existsSync(propsFile)) fail(NO_KEY);
const props = {};
for (const line of readFileSync(propsFile, 'utf8').split('\n')) {
  const i = line.indexOf('=');
  if (i > 0 && !line.startsWith('#')) props[line.slice(0, i).trim()] = line.slice(i + 1).trim();
}
if (!props.storeFile || !existsSync(props.storeFile)) fail(NO_KEY);

const jdk = findJdk();
if (!jdk) fail('No full JDK (javac) found; install JDK 17-21 or set JAVA_HOME');
const env = { ...process.env, JAVA_HOME: jdk };

const r = spawnSync('./gradlew', ['test', 'assembleRelease'], { cwd: androidDir, stdio: 'inherit', env });
if (r.status !== 0) fail('Gradle build failed');

const apk = join(androidDir, 'app', 'build', 'outputs', 'apk', 'release', 'app-release.apk');
if (!existsSync(apk)) fail(`Release APK not found at ${apk}`);
const out = join(root, 'dist-apk', 'phone-tennis.apk');
mkdirSync(dirname(out), { recursive: true });
copyFileSync(apk, out);
console.log(`APK written to ${out}`);
