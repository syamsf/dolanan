import { spawnSync } from 'node:child_process';
import { copyFileSync, existsSync, mkdirSync, readdirSync, readFileSync } from 'node:fs';
import { delimiter, dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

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

// Gradle needs a full JDK (with javac); a JRE-only install fails deep inside Gradle.
const javac = process.platform === 'win32' ? 'javac.exe' : 'javac';

function jdkMajor(home) {
  const res = spawnSync(join(home, 'bin', javac), ['-version'], { encoding: 'utf8' });
  const m = /javac (\d+)/.exec(`${res.stdout}${res.stderr}`);
  return m ? Number(m[1]) : 0;
}

function findJdk() {
  const homes = [];
  if (process.env.JAVA_HOME) homes.push(process.env.JAVA_HOME);
  const scanDirs = process.env.APK_JDK_SCAN_DIRS
    ? process.env.APK_JDK_SCAN_DIRS.split(delimiter)
    : ['/usr/lib/jvm', '/Library/Java/JavaVirtualMachines'];
  for (const dir of scanDirs) {
    if (!existsSync(dir)) continue;
    for (const name of readdirSync(dir)) {
      const mac = join(dir, name, 'Contents', 'Home');
      homes.push(existsSync(mac) ? mac : join(dir, name));
    }
  }
  const found = [];
  for (const home of homes) {
    if (!existsSync(join(home, 'bin', javac))) continue;
    const major = jdkMajor(home);
    if (major >= 17) found.push({ home, major });
  }
  if (found.length === 0) return undefined;
  // JAVA_HOME wins when usable; otherwise prefer the highest JDK up to 21, then anything newer.
  if (process.env.JAVA_HOME && found[0].home === process.env.JAVA_HOME) return found[0].home;
  const rank = (j) => (j.major <= 21 ? 1000 + j.major : 1000 - j.major);
  return found.sort((x, y) => rank(y) - rank(x))[0].home;
}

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
