import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { expect, it } from 'vitest';

it('core never imports games', () => {
  const files = readdirSync('src/core', { recursive: true }).filter((f) => String(f).endsWith('.ts'));
  for (const f of files) expect(readFileSync(join('src/core', String(f)), 'utf8'), String(f)).not.toMatch(/from '[^']*games\//);
});
