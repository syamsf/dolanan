// npm run build:site — all that the public site needs on its server, in dist-site/.
import { execFileSync } from 'node:child_process';
import { copyFileSync, cpSync, existsSync, mkdirSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const at = (...p) => join(root, ...p);
const run = (cmd, ...args) => execFileSync(cmd, args, { cwd: root, stdio: ['ignore', 'inherit', 'inherit'] });
const apk = at('dist-apk', 'dolanan.apk');
if (!existsSync(apk)) {
  console.error('There is no app to offer: npm run apk first.');
  process.exit(1);
}
run('npx', 'vite', 'build', '--logLevel', 'warn');
run('npx', 'vite', 'build', '--config', 'vite.site.config.ts', '--logLevel', 'warn');
cpSync(at('dist'), at('dist-site', 'dist'), { recursive: true });
mkdirSync(at('dist-site', 'dist-apk'));
copyFileSync(apk, at('dist-site', 'dist-apk', 'dolanan.apk'));
cpSync(at('deploy'), at('dist-site', 'deploy'), { recursive: true, filter: (f) => f !== at('deploy', 'practice') });
writeFileSync(at('dist-site', '.dockerignore'), 'deploy\n.dockerignore\n');
writeFileSync(at('dist-site', 'package.json'), '{"type":"module"}\n');
const version = execFileSync('git', ['describe', '--always', '--dirty'], { cwd: root, encoding: 'utf8' }).trim();
writeFileSync(at('dist-site', 'version'), `${version}\n`);
console.log(`dist-site: ${version}`);
