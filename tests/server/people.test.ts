import { appendFileSync, cpSync, existsSync, mkdtempSync, readdirSync, rmSync, utimesSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { peopleFiles } from '../../server/people.ts';

const undo: (() => void)[] = [];
afterEach(() => { for (const f of undo.splice(0)) f(); });

/** A project with only what a player's surface is made from. */
function setup() {
  const root = mkdtempSync(join(tmpdir(), 'pt-people-'));
  undo.push(() => rmSync(root, { recursive: true, force: true }));
  cpSync('src/core/render/person', join(root, 'src/core/render/person'), { recursive: true });
  const made: string[] = [];
  const make = async (jobs: { slot: number; kit: string; file: string }[]): Promise<void> => {
    for (const { slot, kit, file } of jobs) { made.push(`${kit} ${slot}`); writeFileSync(file, 'made'); }
  };
  return { root, made, make, dir: join(root, 'node_modules/.cache/dolanan-people'), source: (f: string) => join(root, 'src/core/render/person', `${f}.ts`) };
}

describe('the players the build makes', () => {
  it('are made once, and again when what they are made from changes', async () => {
    const { root, made, make, source } = setup();
    const first = await peopleFiles(root, 'fighter', make);
    expect(made).toEqual(['fighter 0', 'fighter 2']);
    expect(Object.keys(first)).toEqual(['0', '2']);
    expect(await peopleFiles(root, 'fighter', make)).toEqual(first);
    appendFileSync(source('mover'), '// moves are not part of it\n');
    expect(await peopleFiles(root, 'fighter', make)).toEqual(first);
    expect(made).toHaveLength(2);
    appendFileSync(source('hair'), '// another cut\n');
    expect(await peopleFiles(root, 'fighter', make)).not.toEqual(first);
    expect(made).toHaveLength(4);
  });

  it('only makes the ones that are missing, as after a build that was stopped', async () => {
    const { root, made, make } = setup();
    const files = await peopleFiles(root, 'archer', make);
    rmSync(files[3]!);
    made.length = 0;
    await peopleFiles(root, 'archer', make);
    expect(made).toEqual(['archer 3']);
  });

  it('are thrown away a day after nothing is made that way any more', async () => {
    const { root, make, dir, source } = setup();
    const old = (await peopleFiles(root, 'fighter', make))[0]!;
    const recent = (await peopleFiles(root, 'fighter', make))[2]!;
    const twoDaysAgo = Date.now() / 1000 - 2 * 24 * 3600;
    utimesSync(old, twoDaysAgo, twoDaysAgo);
    await peopleFiles(root, 'fighter', make); // still made that way
    expect(existsSync(old)).toBe(true);
    appendFileSync(source('clay'), '// other clay\n');
    await peopleFiles(root, 'fighter', make);
    expect(existsSync(old)).toBe(false);
    expect(existsSync(recent)).toBe(true);
    expect(readdirSync(dir)).toHaveLength(3);
  });
});
