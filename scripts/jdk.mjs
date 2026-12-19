import { spawnSync } from 'node:child_process';
import { existsSync, readdirSync } from 'node:fs';
import { delimiter, join } from 'node:path';

// Gradle needs a full JDK (with javac); a JRE-only install fails deep inside Gradle.
const javac = process.platform === 'win32' ? 'javac.exe' : 'javac';

function jdkMajor(home) {
  const res = spawnSync(join(home, 'bin', javac), ['-version'], { encoding: 'utf8' });
  const m = /javac (\d+)/.exec(`${res.stdout}${res.stderr}`);
  return m ? Number(m[1]) : 0;
}

export function findJdk() {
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
