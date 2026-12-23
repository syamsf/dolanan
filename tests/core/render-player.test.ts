import { describe, expect, it } from 'vitest';
import { Group, Mesh, Vector3, type MeshStandardMaterial, type Object3D } from 'three';
import type { ContactView, CorePlayerView, GameView } from '../../src/core/game.ts';
import { PlayerMesh, moodAfter, nextHit, swingKind, type NextHit } from '../../src/core/render/player.ts';
import { v3 } from '../../src/core/vec.ts';

const DT = 1 / 60;
const at = (x: number, z: number, over: Partial<CorePlayerView> = {}): CorePlayerView => ({ slot: 0, team: 0, pos: v3(x, 0, z), swinging: 0, owner: false, ...over });
const part = (p: PlayerMesh, name: string): Object3D => p.group.getObjectByName(name)!;
const height = (p: PlayerMesh, name: string): number => {
  p.group.updateMatrixWorld(true);
  return part(p, name).getWorldPosition(new Vector3()).y;
};
/** A player standing still for `sec` with `next` to play. */
function standing(next: NextHit | null, sec: number, slot = 0): PlayerMesh {
  const p = new PlayerMesh(slot, new Group());
  const view = at(0, 5, { slot, team: slot < 2 ? 0 : 1 });
  for (let i = 0; i < sec * 60; i++) p.update(view, next, DT);
  return p;
}

describe('swingKind', () => {
  it('goes by the height of the contact, then by its side', () => {
    expect(swingKind({ inSec: 1, y: 2.4, dx: 0 }, 0)).toBe('over');
    expect(swingKind({ inSec: 1, y: 0.4, dx: 0.5 }, 0)).toBe('under');
    expect(swingKind({ inSec: 1, y: 1.1, dx: 0.5 }, 0)).toBe('fore');
    expect(swingKind({ inSec: 1, y: 1.1, dx: -0.5 }, 0)).toBe('back');
  });
  it('is mirrored for the team facing the other way', () => {
    expect(swingKind({ inSec: 1, y: 1.1, dx: 0.5 }, 1)).toBe('back');
    expect(swingKind({ inSec: 1, y: 1.1, dx: -0.5 }, 1)).toBe('fore');
  });
});

describe('nextHit', () => {
  const contact: ContactView = { slot: 0, inSec: 0.4, pos: v3(1.5, 2, 5), perfectSec: 0.06, swung: false };
  const view = (over: Partial<GameView>): GameView => ({ players: [at(1, 5), at(0, -5, { slot: 2, team: 1 })], contact: null, serveWaitSlot: null, ...over }) as GameView;
  it("is the player's own contact, seen from where they stand", () => {
    expect(nextHit(view({ contact }), 0)).toEqual({ inSec: 0.4, y: 2, dx: 0.5 });
    expect(nextHit(view({ contact }), 2)).toBeNull();
  });
  it('is an underhand hit for a player about to serve from the hand', () => {
    const n = nextHit(view({ serveWaitSlot: 2 }), 2)!;
    expect(swingKind(n, 1)).toBe('under');
    expect(n.inSec).toBeGreaterThan(1); // no wind-up while waiting
  });
});

describe('PlayerMesh', () => {
  it('winds up above the head for an overhead, and low for an underhand', () => {
    const head = height(standing(null, 0.5), 'head');
    expect(height(standing({ inSec: 0.3, y: 2.4, dx: 0 }, 0.5), 'hand')).toBeGreaterThan(head);
    expect(height(standing({ inSec: 0.3, y: 0.3, dx: 0.3 }, 0.5), 'hand')).toBeLessThan(head - 0.5);
  });

  it('stays ready until the hit is close', () => {
    expect(height(standing({ inSec: 0.9, y: 2.4, dx: 0 }, 0.5), 'hand')).toBeCloseTo(height(standing(null, 0.5), 'hand'), 2);
  });

  it('finishes the swing it wound up for, though the next hit is already the opponent\'s', () => {
    const p = standing({ inSec: 0.05, y: 2.4, dx: 0 }, 0.5);
    p.update(at(0, 5, { swinging: 0.05 }), null, DT);
    expect(height(p, 'hand')).toBeGreaterThan(1.6);
    for (let i = 2; i < 18; i++) p.update(at(0, 5, { swinging: i / 20 }), null, DT);
    expect(height(p, 'hand')).toBeLessThan(1.4);
  });

  it('runs with the legs apart, but a jump to a new position is not a run', () => {
    const stride = (p: PlayerMesh) => Math.abs(part(p, 'leg-0').rotation.x - part(p, 'leg-1').rotation.x);
    const p = new PlayerMesh(0, new Group());
    let widest = 0;
    for (let i = 0; i < 60; i++) {
      p.update(at(0, 5 - i * 0.08), null, DT);
      widest = Math.max(widest, stride(p));
    }
    expect(widest).toBeGreaterThan(0.6);
    const q = standing(null, 0.5);
    for (let i = 0; i < 30; i++) {
      q.update(at(3, 9), null, DT);
      expect(stride(q)).toBeLessThan(0.05);
    }
    expect(q.group.position.x).toBe(3);
  });

  it('sways with the arms out while stumbling, and is upright again after', () => {
    const p = standing(null, 0.5);
    const spread = (): number => {
      p.group.updateMatrixWorld(true);
      return part(p, 'hand').getWorldPosition(new Vector3()).x - part(p, 'head').getWorldPosition(new Vector3()).x; // it sways too
    };
    const before = [spread(), height(p, 'head')];
    p.update(at(0, 5, { stumble: 0.9 }), null, DT);
    expect(spread()).toBeGreaterThan(before[0]! + 0.2);
    expect(height(p, 'head')).toBeLessThan(before[1]! - 0.1);
    for (let i = 0; i < 30; i++) p.update(at(0, 5, { stumble: 0 }), null, DT);
    expect(spread()).toBeCloseTo(before[0]!, 1);
    expect(height(p, 'head')).toBeCloseTo(before[1]!, 1);
  });

  it.each([[0, -1], [2, 1]])('stumbles forward, towards the net, on either side (slot %i)', (slot, toNet) => {
    const p = standing(null, 0.5, slot);
    const headZ = (): number => {
      p.group.updateMatrixWorld(true);
      return part(p, 'head').getWorldPosition(new Vector3()).z * toNet;
    };
    const before = headZ();
    p.update(at(0, 5, { slot, team: slot < 2 ? 0 : 1, stumble: 1 }), null, DT);
    expect(headZ()).toBeGreaterThan(before + 0.2);
  });

  describe('at the end of a point', () => {
    const live = (p: PlayerMesh, sec: number, over: Partial<CorePlayerView> = {}): void => {
      for (let i = 0; i < sec * 60; i++) p.update(at(0, 5, over), null, DT);
    };
    const mouth = (p: PlayerMesh): number => part(p, 'mouth').rotation.z;

    it('the pair that won it cheers, the other droops, and nobody does once the next serve is due', () => {
      expect([0, 1, 2, 3].map((slot) => moodAfter(slot, 0))).toEqual(['cheer', 'cheer', 'droop', 'droop']);
      expect([0, 1, 2, 3].map((slot) => moodAfter(slot, 1))).toEqual(['droop', 'droop', 'cheer', 'cheer']);
      expect([0, 1, 2, 3].map((slot) => moodAfter(slot, null))).toEqual([null, null, null, null]);
    });

    it('a winner cheers with the racket up, and a loser hangs the head and stops smiling', () => {
      const ready = standing(null, 0.5);
      const won = standing(null, 0.5);
      const lost = standing(null, 0.5);
      won.setMood('cheer');
      lost.setMood('droop');
      live(won, 0.5);
      live(lost, 0.5);
      expect(height(won, 'hand')).toBeGreaterThan(height(won, 'head'));
      expect(height(lost, 'head')).toBeLessThan(height(ready, 'head') - 0.05);
      expect(mouth(won)).toBe(mouth(ready));
      expect(mouth(lost)).not.toBe(mouth(ready));
    });

    it.each(['cheer', 'droop'] as const)('a %s is over soon after the next serve is due', (mood) => {
      const p = standing(null, 0.5);
      const before = [height(p, 'hand'), height(p, 'head'), mouth(p)];
      p.setMood(mood);
      live(p, 1);
      p.setMood(null);
      live(p, 0.8);
      [height(p, 'hand'), height(p, 'head'), mouth(p)].forEach((v, i) => expect(v).toBeCloseTo(before[i]!, 1));
    });

    it('a swing or a stumble comes first', () => {
      for (const over of [{ swinging: 0.9 }, { stumble: 0.05 }]) {
        const p = standing(null, 0.5);
        p.setMood('cheer');
        live(p, 0.5, over);
        expect(height(p, 'hand')).toBeLessThan(height(p, 'head'));
      }
    });

    it('a player hidden meanwhile comes back neutral', () => {
      const p = standing(null, 0.5);
      const before = height(p, 'hand');
      p.setMood('cheer');
      live(p, 0.5);
      p.reset();
      live(p, 0.1);
      expect(height(p, 'hand')).toBeCloseTo(before, 1);
    });
  });

  it('partners look different, and each team has its colour', () => {
    const colors = (slot: number) => {
      const out = new Set<string>();
      new PlayerMesh(slot, new Group()).group.traverse((o) => {
        if (o instanceof Mesh) out.add((o.material as MeshStandardMaterial).color.getHexString());
      });
      return [...out].sort().join();
    };
    expect(new Set([0, 1, 2, 3].map(colors)).size).toBe(4);
    expect(colors(0)).toContain('ff6a2b');
    expect(colors(1)).toContain('ff6a2b');
    expect(colors(2)).toContain('2f86ff');
  });
});
