import { Bone, Object3D, Quaternion, Vector3 } from 'three';
import { describe, expect, it } from 'vitest';
import type { CourtScene, Game, GameView } from '../../src/core/game.ts';
import { CourtPlayer } from '../../src/core/render/person/courtPlayer.ts';
import { moodAfter, nextHit } from '../../src/core/render/player.ts';
import { badminton } from '../../src/games/badminton/index.ts';
import { tennis } from '../../src/games/tennis/index.ts';

const SEC = 40;

interface Seen {
  hits: number;
  /** The worst of each, with where it was: the racket's middle from the ball in the picture of a hit, m; a foot flat on the floor from
   * where it came down, m; a bone's way in a picture, m in 1/60 s. */
  off: [number, string];
  slid: [number, string];
  jump: [number, string];
  /** The same as `off` for a serve of badminton, whose shuttle leaves the hand first: from where it is drawn, at its nearest. */
  dropped: number;
  /** How often the racket turned right over in one picture, out of a slow or an even turn. */
  flips: string[];
  /** How near a planned miss went past the racket's middle, m. */
  past: number[];
  serves: number;
  /** How soon before a serve the ball was in the hand, s: the least. */
  ready: number;
}

/** Watches the players of a match of computers. */
function watch(game: Game, slots: readonly number[], fps: number, seed: number, difficulty: 'easy' | 'normal' | 'hard'): Seen {
  const scene = game.createScene() as CourtScene;
  const match = game.createMatch({ mode: slots.length > 2 ? 'doubles' : 'singles', length: game.defaultLength, controllers: Object.fromEntries(slots.map((s) => [s, 'ai'])), difficulty, seed });
  const players = slots.map((slot) => {
    const racket = scene.racket();
    const middle = new Object3D();
    middle.position.y = racket.userData.middle as number;
    racket.add(middle);
    const player = new CourtPlayer(slot, racket, scene.style);
    const bones: Bone[] = [];
    player.group.traverse((o) => { if (o instanceof Bone) bones.push(o); });
    return { slot, player, middle, bones, was: new Map<string, Vector3>(), stood: new Map<string, Vector3>(), root: null as Vector3 | null, turn: null as Quaternion | null, by: 0, miss: null as { near: number; age: number } | null };
  });
  const seen: Seen = { hits: 0, off: [0, ''], slid: [0, ''], jump: [0, ''], dropped: 0, flips: [], past: [], serves: 0, ready: 9 };
  const worse = (k: 'off' | 'slid' | 'jump', far: number, at: string): void => { if (far > seen[k][0]) seen[k] = [far, at]; };
  let winner: 0 | 1 | null = null;
  let caught = 0;
  /** Badminton: who has just served, and how near the racket has been to the shuttle since. */
  let serve: { slot: number; near: number; age: number } | null = null;
  for (let i = 0; i < SEC * fps; i++) {
    const hits = new Map<number, Vector3>();
    for (const e of match.step(1 / fps)) {
      if (e.type === 'hit' && e.label === 'SERVE') serve = { slot: e.slot, near: 9, age: 0 };
      if (e.type === 'hit') {
        players.find((p) => p.slot === e.slot)!.player.hit(e.pos, e.kind);
        hits.set(e.slot, new Vector3(e.pos.x, e.pos.y, e.pos.z));
      }
      if (e.type === 'point' || e.type === 'match') winner = e.team;
    }
    const view: GameView = match.view;
    if (view.atServeBoundary) winner = null;
    const held = scene.held(view.scene);
    for (const w of players) {
      const p = view.players.find((q) => q.slot === w.slot)!;
      const serving = w.slot === view.serveWaitSlot;
      w.player.setMood(moodAfter(w.slot, winner));
      w.player.update(p, nextHit(view, w.slot, scene.serve), 1 / fps, {
        ball: view.ball, held: serving ? held : null, pause: view.serveWaitSlot !== null,
      });
      w.player.group.updateMatrixWorld(true);
      const at = `player ${w.slot} at ${(i / fps).toFixed(3)} s`;
      if (serving && held) caught = w.player.caught ? caught + 1 / fps : 0;
      const ball = hits.get(w.slot);
      if (ball && !serve) {
        seen.hits++;
        worse('off', w.middle.getWorldPosition(new Vector3()).distanceTo(ball), at);
      }
      const now = new Map(w.bones.map((b) => [b.name, new Vector3().setFromMatrixPosition(b.matrixWorld)]));
      const root = w.player.group.position.clone();
      if (w.root && w.root.distanceTo(root) > 1.2) { // put somewhere else, as at a change of sides
        w.was.clear();
        w.stood.clear();
        w.turn = null;
      }
      w.root = root;
      const turn = w.middle.getWorldQuaternion(new Quaternion());
      const over = turn.clone().multiply(new Quaternion(0, 1, 0, 0)); // the other side of the racket looks the same
      const by = w.turn ? Math.min(w.turn.angleTo(turn), w.turn.angleTo(over)) : 0;
      if (by > 0.9 && by > 2.2 * w.by && fps > 60) seen.flips.push(`${by.toFixed(2)} rad, ${at}`);
      [w.turn, w.by] = [turn, by];
      const next = nextHit(view, w.slot, scene.serve);
      if (next?.miss && next.inSec < 0.2) w.miss ??= { near: 9, age: 0 };
      if (hits.size > 0) w.miss = null;
      if (w.miss && view.ball) w.miss.near = Math.min(w.miss.near, w.middle.getWorldPosition(new Vector3()).distanceTo(view.ball as Vector3));
      if (w.miss && (w.miss.age += 1 / fps) > 0.6) {
        seen.past.push(w.miss.near);
        w.miss = null;
      }
      for (const [name, to] of now) if (w.was.has(name)) worse('jump', to.distanceTo(w.was.get(name)!) * (fps / 60), `${name} of ${at}`);
      for (const side of ['R', 'L']) {
        const toe = now.get(`toe${side}`)!;
        if (toe.y > 0.0225 || now.get(`foot${side}`)!.y > 0.098) { // the heel or all of it is up
          w.stood.delete(side);
          continue;
        }
        const from = w.stood.get(side) ?? toe;
        w.stood.set(side, from);
        worse('slid', Math.hypot(toe.x - from.x, toe.z - from.z), `${side} of ${at}`);
      }
      w.was = now;
    }
    for (const [a, b] of [[0, 1], [2, 3]] as const) if (slots.length > 2) CourtPlayer.meet(players[a]!.player, players[b]!.player);
    scene.update(view.scene, 1 / fps, held === null || caught > 0);
    if (serve) {
      const shuttle = scene.root.getObjectByName('shuttle')!.position;
      serve.near = Math.min(serve.near, players.find((p) => p.slot === serve!.slot)!.middle.getWorldPosition(new Vector3()).distanceTo(shuttle));
      serve.age += 1 / fps;
      if (serve.age > 0.12) {
        seen.dropped = Math.max(seen.dropped, serve.near);
        serve = null;
      }
    }
    if (!held && caught > 0) {
      seen.serves++;
      seen.ready = Math.min(seen.ready, caught);
      caught = 0;
    }
  }
  return seen;
}

describe.each([['tennis', tennis], ['badminton', badminton]] as const)('the players of %s, in whole matches', (_, game) => {
  it.each([
    [30, [0, 2], 'hard'], [60, [0, 1, 2, 3], 'normal'], [144, [0, 2], 'easy'],
  ] as const)('meet the ball and stand on their feet, at %i fps', (fps, slots, level) => {
    const seen = watch(game, slots, fps, 5, level);
    expect(seen.hits).toBeGreaterThan(10);
    expect(seen.off[0], seen.off[1]).toBeLessThan(0.05);
    expect(seen.dropped).toBeLessThan(0.1);
    expect(seen.slid[0], seen.slid[1]).toBeLessThan(0.01);
    expect(seen.flips).toEqual([]);
    expect(Math.min(9, ...seen.past)).toBeGreaterThan(0.2);
    expect(seen.jump[0], seen.jump[1]).toBeLessThan(0.55);
    expect(seen.serves).toBeGreaterThan(2);
    expect(seen.ready).toBeGreaterThan(0.03);
  }, 30_000);
});
