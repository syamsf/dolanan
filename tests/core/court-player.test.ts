import { describe, expect, it } from 'vitest';
import { Color, Group, Mesh, Object3D, Vector3 } from 'three';
import type { ContactView, CorePlayerView, GameView } from '../../src/core/game.ts';
import { disposeTree } from '../../src/core/render/dispose.ts';
import { CourtPlayer } from '../../src/core/render/person/courtPlayer.ts';
import type { Style } from '../../src/core/render/person/swingTrack.ts';
import { TEAM_COLORS, moodAfter, nextHit, type NextHit } from '../../src/core/render/player.ts';
import { buildRacket } from '../../src/games/badminton/render/racket.ts';
import { buildRacket as buildTennisRacket } from '../../src/games/tennis/render/racket.ts';
import { v3 } from '../../src/core/vec.ts';

const DT = 1 / 60;
const at = (x: number, z: number, over: Partial<CorePlayerView> = {}): CorePlayerView => ({ slot: 0, team: 0, pos: v3(x, 0, z), swinging: 0, owner: false, ...over });
/** A racket with a mark, 'top', in the middle of its head. */
function racket(): Group {
  const g = new Group();
  const top = new Object3D();
  top.name = 'top';
  top.position.y = 0.65;
  g.add(top);
  return g;
}
const coming = (inSec: number, x: number, y: number, z = 5): NextHit => ({ inSec, pos: v3(x, y, z), sure: false });
const part = (p: CourtPlayer, name: string): Object3D => p.group.getObjectByName(name)!;
const middleOf = (p: CourtPlayer, up = 0.686): Vector3 => {
  p.group.updateMatrixWorld(true);
  return part(p, 'racket').localToWorld(new Vector3(0, up, 0));
};
const height = (p: CourtPlayer, name: string): number => {
  p.group.updateMatrixWorld(true);
  return part(p, name).getWorldPosition(new Vector3()).y;
};
/** A player standing still for `sec` with `next` to play. */
function standing(next: NextHit | null, sec: number, slot = 0): CourtPlayer {
  const p = new CourtPlayer(slot, racket(), 'badminton');
  const view = at(0, 5, { slot, team: slot < 2 ? 0 : 1 });
  for (let i = 0; i < sec * 60; i++) p.update(view, next, DT);
  return p;
}

describe('nextHit', () => {
  const contact: ContactView = { slot: 0, inSec: 0.4, pos: v3(1.5, 2, 5), perfectSec: 0.06, swung: false, planned: null };
  const view = (over: Partial<GameView>): GameView => ({ players: [at(1, 5), at(0, -5, { slot: 2, team: 1 })], contact: null, serveWaitSlot: null, ...over }) as GameView;
  it("is the player's own contact, at the ideal moment while they have not swung", () => {
    expect(nextHit(view({ contact }), 0, 'toss')).toEqual({ inSec: 0.4, pos: v3(1.5, 2, 5), sure: false });
    expect(nextHit(view({ contact }), 2, 'toss')).toBeNull();
  });
  it('is the planned hit once there is one', () => {
    const planned = { inSec: 0.3, pos: v3(1.2, 2.2, 4) };
    expect(nextHit(view({ contact: { ...contact, planned } }), 0, 'hand')).toEqual({ ...planned, sure: true });
  });
  it('knows of a miss, and of a player who is fooled', () => {
    const planned = { inSec: 0.3, pos: v3(1.2, 2.2, 4), miss: true as const };
    expect(nextHit(view({ contact: { ...contact, planned, fooled: true } }), 0, 'hand')).toEqual({ ...planned, sure: true, waiting: true });
  });
  it('is over once their one swing is spent', () => {
    expect(nextHit(view({ contact: { ...contact, swung: true } }), 0, 'hand')).toBeNull();
  });
  it('is a serve from the hand for a player about to serve, unless the ball is tossed first', () => {
    expect(nextHit(view({ serveWaitSlot: 2 }), 2, 'hand')).toMatchObject({ serve: true, sure: false });
    expect(nextHit(view({ serveWaitSlot: 2 }), 0, 'hand')).toBeNull();
    expect(nextHit(view({ serveWaitSlot: 2 }), 2, 'toss')).toBeNull();
  });
});

describe('CourtPlayer', () => {
  it('winds up above the head for an overhead, and low for an underhand', () => {
    const head = height(standing(null, 0.5), 'head');
    expect(height(standing(coming(0.3, 0, 2.4), 0.5), 'top')).toBeGreaterThan(head);
    expect(height(standing(coming(0.3, 0.3, 0.3), 0.5), 'top')).toBeLessThan(head - 0.5);
  });

  it('stays ready until the hit is close', () => {
    // long enough to have stepped beside the ball, which takes a lean of its own
    expect(height(standing(coming(0.9, 0, 2.4), 1.1), 'handR')).toBeCloseTo(height(standing(null, 1.1), 'handR'), 2);
  });

  it('finishes the swing it wound up for, though the next hit is already the opponent\'s', () => {
    const p = standing(coming(0.05, 0, 2.4), 0.5);
    p.update(at(0, 5, { swinging: 0.05 }), null, DT);
    expect(height(p, 'handR')).toBeGreaterThan(1.6);
    for (let i = 2; i < 18; i++) p.update(at(0, 5, { swinging: i / 20 }), null, DT);
    expect(height(p, 'handR')).toBeLessThan(1.4);
  });

  it('runs in steps, but a jump to a new position is not a run', () => {
    const feet = (p: CourtPlayer): Vector3[] => {
      p.group.updateMatrixWorld(true);
      return [0, 1].map((i) => part(p, i ? 'footL' : 'footR').getWorldPosition(new Vector3()));
    };
    const apart = ([a, b]: Vector3[]): number => Math.abs(a!.z - b!.z);
    const p = new CourtPlayer(0, new Group(), 'badminton');
    let widest = 0;
    let highest = 0;
    for (let i = 0; i < 60; i++) {
      p.update(at(0, 5 - i * 0.08), null, DT);
      widest = Math.max(widest, apart(feet(p)));
      highest = Math.max(highest, ...feet(p).map((f) => f.y));
    }
    expect(widest).toBeGreaterThan(0.4);
    expect(highest).toBeGreaterThan(0.18);
    const q = standing(null, 0.5);
    const still = apart(feet(q));
    for (let i = 0; i < 30; i++) {
      q.update(at(3, 9), null, DT);
      expect(apart(feet(q))).toBeLessThan(still + 0.05);
    }
    expect(q.group.position.x).toBe(3);
  });

  it.each([[0, 4, 0], [2, -4, 0], [0, 4, 1], [2, -4, 1]])('meets the ball with the racket in the frame of the hit (slot %i, at z %i, stumble %i)', (slot, z, stumble) => {
    const p = new CourtPlayer(slot, buildRacket(), 'badminton');
    const ball = v3(1.4, 1.2, z);
    const me = { ...at(0, z, { slot, team: slot < 2 ? 0 : 1 }), goal: v3(1.4, 0, z) };
    for (let i = 48; i > 0; i--) p.update(me, { inSec: i * DT, pos: ball, sure: true }, DT, { ball, held: null });
    p.hit(ball);
    p.update({ ...me, swinging: 0.05, stumble }, null, DT, { ball, held: null });
    p.group.updateMatrixWorld(true);
    const middle = middleOf(p);
    expect(middle.distanceTo(new Vector3(ball.x, ball.y, ball.z))).toBeLessThan(0.05);
  });

  const PLACES = [[2.6, 0.2, -0.4], [2.2, -0.1, -0.2], [1.9, 0.5, -0.4], [1.5, 0.8, -0.3], [1.2, -0.7, -0.4], [1, 0.8, -0.5], [0.8, -0.6, -0.5], [0.4, 0.5, -0.7], [0.3, -0.5, -0.7], [0.15, 0.6, -0.8]] as const;
  describe.each(['tennis', 'badminton'] as const)('in %s', (style: Style) => {
    it.each([30, 60, 144])('has the racket on the ball in the picture of the hit, for everyone, wherever the ball is met, at %i fps', (fps) => {
      const up = style === 'tennis' ? 0.6076 : 0.686;
      for (const slot of [0, 1, 2, 3]) {
        const f = slot < 2 ? 1 : -1;
        for (const z of [9, 3]) {
          for (const [y, x, ahead] of PLACES) {
            const p = new CourtPlayer(slot, style === 'tennis' ? buildTennisRacket() : buildRacket(), style);
            const ball = v3(f * x, y, f * (z + ahead));
            const me = { ...at(0, f * z, { slot, team: slot < 2 ? 0 : 1 }) };
            for (let i = Math.round(0.8 * fps); i > 0; i--) p.update(me, { inSec: i / fps, pos: ball, sure: true }, 1 / fps, { ball, held: null });
            p.hit(ball);
            p.update({ ...me, swinging: 0.05 }, null, 1 / fps, { ball, held: null });
            expect(middleOf(p, up).distanceTo(new Vector3(ball.x, ball.y, ball.z)), `slot ${slot} at ${[x, y, ahead]}, z ${z}`).toBeLessThan(0.05);
          }
        }
      }
    });
  });

  it('runs for a hit that is certain, though the match has yet to send them', () => {
    const p = standing(null, 0.5);
    const ball = v3(3.2, 1.2, 8.5);
    for (let i = 30; i > 0; i--) {
      const x = p.group.position.x;
      p.update({ ...at(0, 5), goal: v3(0, 0, 5) }, { inSec: i * DT, pos: ball, sure: true }, DT);
      expect(p.group.position.x).toBeGreaterThanOrEqual(x - 0.001); // never put back
    }
    expect(p.group.position.distanceTo(new Vector3(0, 0, 5))).toBeGreaterThan(1.5);
  });

  it.each([[2.9, 5], [2.3, 4], [1.2, 5], [0.4, 3]])('swings too late at a ball the computer misses (%d m up, falling at %d m/s)', (y, fall) => {
    const p = new CourtPlayer(2, buildRacket(), 'badminton');
    const me = { ...at(0, -4, { slot: 2, team: 1 as const }), goal: v3(0, 0, -4) };
    let nearest = Infinity;
    let highest = 0;
    for (let i = 48; i > -30; i--) {
      const ball = v3(0.3, Math.max(0.05, y + fall * i * DT), -4 + i * DT * 2); // it comes from the net
      p.update({ ...me, swinging: i < 0 && i > -18 ? 0.5 : 0 }, i > 0 ? { inSec: i * DT, pos: v3(0.3, y, -4), sure: true, miss: true } : i > -10 ? { inSec: i * DT, pos: v3(0.3, y, -4), sure: false } : null, DT, { ball, held: null });
      p.group.updateMatrixWorld(true);
      const middle = middleOf(p);
      if (Math.abs(i) < 15) nearest = Math.min(nearest, middle.distanceTo(new Vector3(ball.x, ball.y, ball.z)));
      highest = Math.max(highest, middle.distanceTo(new Vector3(0.3, y, -4)) < 0.1 ? 1 : 0);
    }
    expect(nearest).toBeGreaterThan(0.3);
    expect(highest).toBe(1); // it did swing there, only too late
  });

  it('stands there while fooled, and then runs', () => {
    const p = standing(null, 0.5);
    const hit = { inSec: 0.9, pos: v3(2.5, 0.8, 3), sure: true };
    for (let i = 0; i < 20; i++) p.update({ ...at(0, 5), goal: v3(0, 0, 5) }, { ...hit, inSec: 0.9 - i * DT, waiting: true }, DT);
    expect(p.group.position.distanceTo(new Vector3(0, 0, 5))).toBeLessThan(0.05);
    for (let i = 20; i < 50; i++) p.update({ ...at(0, 5), goal: v3(2.5, 0, 3) }, { ...hit, inSec: 0.9 - i * DT }, DT);
    expect(p.group.position.distanceTo(new Vector3(0, 0, 5))).toBeGreaterThan(1.5);
  });

  it('is in time for a low ball on the backhand side, where tennis stands them further off', () => {
    const p = new CourtPlayer(0, buildRacket(), 'badminton');
    const ball = v3(-3, 0.35, 11);
    const goal = v3(-2, 0, 11); // a metre to the right of the ball
    for (let i = 42; i > 0; i--) p.update({ ...at(Math.max(-2, 2 - (42 - i) * 0.1), 11), goal }, { inSec: i * DT, pos: ball, sure: false }, DT);
    p.hit(ball);
    let nearest = Infinity;
    for (let i = 0; i < 5; i++) {
      p.update({ ...at(-2, 11), goal: v3(0, 0, 11), swinging: 0.1 }, null, DT);
      p.group.updateMatrixWorld(true);
      nearest = Math.min(nearest, middleOf(p).distanceTo(new Vector3(ball.x, ball.y, ball.z)));
    }
    expect(nearest).toBeLessThan(0.05);
  });

  it('holds the ball to serve in the free hand', () => {
    const p = new CourtPlayer(0, racket(), 'badminton');
    const held = v3(-0.3, 1.05, 4.7);
    for (let i = 0; i < 30; i++) p.update(at(0, 5), null, DT, { ball: held, held });
    p.group.updateMatrixWorld(true);
    expect(part(p, 'handL').getWorldPosition(new Vector3()).distanceTo(new Vector3(held.x, held.y, held.z))).toBeLessThan(0.12);
  });

  it('hurries to where the ball is waiting to be served', () => {
    const p = standing(null, 0.5);
    const held = v3(0.9, 1, 3.45);
    for (let i = 0; i < 24; i++) p.update(at(1.3, 3.7), null, DT, { ball: held, held });
    p.group.updateMatrixWorld(true);
    expect(part(p, 'handL').getWorldPosition(new Vector3()).distanceTo(new Vector3(held.x, held.y, held.z))).toBeLessThan(0.15);
  });

  it('looks at the ball', () => {
    const turn = (x: number): number => {
      const p = new CourtPlayer(0, racket(), 'badminton');
      for (let i = 0; i < 40; i++) p.update(at(0, 5), null, DT, { ball: v3(x, 1.5, 0), held: null });
      p.group.updateMatrixWorld(true);
      return part(p, 'head').getWorldDirection(new Vector3()).x; // +z, the back of the head
    };
    expect(turn(4)).toBeLessThan(-0.3);
    expect(turn(-4)).toBeGreaterThan(0.3);
  });

  it('stays in one piece whatever it is told', () => {
    const p = new CourtPlayer(2, racket(), 'badminton');
    const spots = [v3(0, 9, -3), v3(5, 0, 5), v3(0, 0, -5), v3(0, 1.4, -5)];
    for (let i = 0; i < 400; i++) {
      const pos = spots[i % 4]!;
      const next = i % 3 ? { inSec: ((i % 50) - 25) / 60, pos, sure: i % 2 === 0 } : null;
      if (i % 37 === 0) p.hit(pos);
      p.update(at((i % 90) / 30, -5, { slot: 2, team: 1, swinging: i % 20 > 14 ? 0.5 : 0, stumble: (i % 60) / 60 }), next, i % 11 ? DT : 0.4, { ball: pos, held: null });
    }
    p.group.updateMatrixWorld(true);
    p.group.traverse((o) => expect(o.matrixWorld.elements.every(Number.isFinite), o.name).toBe(true));
  });

  it('is cheap to draw, and lets go of what it used', () => {
    const p = new CourtPlayer(1, buildRacket(), 'badminton');
    let meshes = 0;
    let freed = 0;
    p.group.traverse((o) => {
      if (!(o instanceof Mesh)) return;
      meshes++;
      o.geometry.addEventListener('dispose', () => freed++);
    });
    expect(meshes).toBeLessThanOrEqual(12);
    disposeTree(p.group);
    expect(freed).toBe(meshes);
  });

  it('sways with the arms out while stumbling, and is upright again after', () => {
    const p = standing(null, 0.5);
    const spread = (): number => {
      p.group.updateMatrixWorld(true);
      return part(p, 'handR').getWorldPosition(new Vector3()).x - part(p, 'head').getWorldPosition(new Vector3()).x; // it sways too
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
    const live = (p: CourtPlayer, sec: number, over: Partial<CorePlayerView> = {}): void => {
      for (let i = 0; i < sec * 60; i++) p.update(at(0, 5, over), null, DT);
    };
    const mouth = (p: CourtPlayer): number => p['person'].face.uMouth.value.x;

    it('the pair that won it cheers, the other droops, and nobody does once the next serve is due', () => {
      expect([0, 1, 2, 3].map((slot) => moodAfter(slot, 0))).toEqual(['cheer', 'cheer', 'droop', 'droop']);
      expect([0, 1, 2, 3].map((slot) => moodAfter(slot, 1))).toEqual(['droop', 'droop', 'cheer', 'cheer']);
      expect([0, 1, 2, 3].map((slot) => moodAfter(slot, null))).toEqual([null, null, null, null]);
    });

    it('a winner cheers with the racket up, and a loser hangs the head and stops smiling', () => {
      const [ready, won, lost] = [standing(null, 0.5), standing(null, 0.5), standing(null, 0.5)];
      won.setMood('cheer');
      lost.setMood('droop');
      live(won, 0.7);
      live(lost, 1.6);
      const down = (p: CourtPlayer): number => part(p, 'head').getWorldDirection(new Vector3()).y; // +z, the back of the head
      expect(height(won, 'handR')).toBeGreaterThan(height(won, 'head'));
      expect(middleOf(won, 0.65).y).toBeGreaterThan(height(won, 'handR') + 0.3);
      expect(down(lost)).toBeGreaterThan(down(ready) + 0.3);
      expect(middleOf(lost, 0.65).y).toBeLessThan(0.6);
      expect(mouth(won)).toBeGreaterThan(mouth(ready));
      expect(mouth(lost)).toBeLessThan(mouth(ready));
    });

    it.each(['cheer', 'droop'] as const)('a %s is over soon after the next serve is due', (mood) => {
      const p = standing(null, 0.5);
      const before = [height(p, 'handR'), height(p, 'head'), mouth(p)];
      p.setMood(mood);
      live(p, 1);
      p.setMood(null);
      live(p, 0.8);
      [height(p, 'handR'), height(p, 'head'), mouth(p)].forEach((v, i) => expect(v).toBeCloseTo(before[i]!, 1));
    });

    /** Where two partners at `x` stand 0.8 s after a won point, m, the second one stumbling at first. */
    function goes(x0: number, x1: number, stumble = 0): number[] {
      const [a, b] = [0, 1].map((slot) => new CourtPlayer(slot, racket(), 'badminton')) as [CourtPlayer, CourtPlayer];
      for (let i = 0; i < 48; i++) {
        for (const p of [a, b]) p.setMood('cheer');
        a.update(at(x0, 5), null, DT);
        b.update(at(x1, 5, { slot: 1, ...(stumble && i < 30 ? { stumble } : {}) }), null, DT);
        CourtPlayer.meet(a, b);
      }
      return [a, b].map((p) => Math.round(p.group.position.x * 20) / 20);
    }

    it('partners near each other go and tap their rackets together, high up', () => {
      const two = [at(1, 5), at(-1.2, 5.4, { slot: 1 })];
      const players = two.map((v) => new CourtPlayer(v.slot, racket(), 'badminton'));
      let near = 9;
      let up = 0;
      for (let i = 0; i < 150; i++) {
        players.forEach((p, k) => {
          p.setMood(i < 30 ? null : 'cheer');
          p.update(two[k]!, null, DT);
        });
        CourtPlayer.meet(players[0]!, players[1]!);
        const [a, b] = players.map((p) => middleOf(p, 0.65)) as [Vector3, Vector3];
        if (a.distanceTo(b) < near) [near, up] = [a.distanceTo(b), a.y];
      }
      expect(near).toBeLessThan(0.3);
      expect(up).toBeGreaterThan(1.6);
    });

    it('partners far apart are glad where they are', () => {
      expect(goes(3, -3)).toEqual([3, -3]);
    });

    it('nobody goes alone: not while the partner is still in a stumble', () => {
      expect(goes(1, -1)).not.toEqual([1, -1]);
      expect(goes(1, -1, 0.5)).toEqual([1, -1]);
    });

    it('a swing or a stumble comes first', () => {
      for (const over of [{ swinging: 0.9 }, { stumble: 0.05 }]) {
        const p = standing(null, 0.5);
        p.setMood('cheer');
        live(p, 0.5, over);
        expect(height(p, 'handR')).toBeLessThan(height(p, 'head'));
      }
    });

    it('a player hidden meanwhile comes back neutral', () => {
      const p = standing(null, 0.5);
      const before = height(p, 'handR');
      p.setMood('cheer');
      live(p, 0.5);
      p.reset();
      live(p, 0.1);
      expect(height(p, 'handR')).toBeCloseTo(before, 1);
    });
  });

  it('partners look different, and each team has its colour', () => {
    const all = [0, 1, 2, 3].map((slot) => new CourtPlayer(slot, new Group(), 'tennis')['person']);
    expect(new Set(all.map(({ who }) => `${who.hair} ${who.skin} ${who.style}`)).size).toBe(4);
    expect(all.map(({ dye }) => dye.getHexString())).toEqual([0, 0, 1, 1].map((t) => new Color(TEAM_COLORS[t]).getHexString()));
  });
});
