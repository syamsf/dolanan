import { execFileSync } from 'node:child_process';
import { expect, it } from 'vitest';

it('the report can be read by Node as it is, without a build: npm run report does', () => {
  const said = execFileSync('node', ['--input-type=module', '-e', "const { report } = await import('./server/report.ts'); console.log(typeof report)"], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] });
  expect(said.trim()).toBe('function');
});
