import { Mesh, MeshStandardMaterial, SphereGeometry, Vector3 } from 'three';
import type { View } from '../../follow.ts';
import type { CameraPose, GameEvent, Sky, SoundCue } from '../../game.ts';
import { canvasTexture } from '../../render/kit.ts';
import { Athlete } from '../../render/person/athlete.ts';
import { TEAM_COLORS } from '../../render/player.ts';
import { Swoosh } from '../../render/swoosh.ts';
import { RingCue } from '../../stage/ring.ts';
import { StageScene, type Aim, type Place } from '../../stage/scene.ts';
import { v3, type Vec3 } from '../../vec.ts';
import { BALL, type Court } from '../ball.ts';
import { SERVE, type RallyView } from '../match.ts';
import type { Shot } from '../shots.ts';
import { paddle } from './paddle.ts';
import { READY, STROKES } from './strokes.ts';

/** Partners wear another colour than each other, near enough to belong together. */
export const KITS = [TEAM_COLORS[0], '#ffb02e', TEAM_COLORS[1], '#12a594'] as const;
const FACES = ['#ff6a2b', '#ffb02e', '#2f86ff', '#12a594'] as const;
const TRAIL: Partial<Record<Shot, string>> = {
  dink: '#5ad1ff', wide: '#5ad1ff', drop: '#5ad1ff', corner: '#5ad1ff', tray: '#5ad1ff', drive: '#ff9a2e', feet: '#ff9a2e', speed: '#ff7a1a', lob: '#b98cff', smash: '#ffd21f', three: '#ffd21f',
};
/** The free hand holds the ball out before a serve. */
const HOLDS = { lx: 0.24, ly: 0.02, lz: -0.12, lg: -0.2 } as const;

const pock = (hz: number, noise: number): SoundCue => ({ own: (d) => { d.tone(hz, hz * 0.62, 0.07, 0.4, 0, 'triangle'); d.noise(0.045, noise, 0.4, 1.6); } });
export const RALLY_SOUNDS: Readonly<Record<string, SoundCue>> = {
  bounce: 'bounce', net: 'net', tock: pock(1500, 2300), pock: pock(520, 1300),
  glass: { own: (d) => { d.tone(300, 210, 0.12, 0.35); d.noise(0.07, 1000, 0.35, 1.2); d.tone(1900, 1850, 0.14, 0.05, 0, 'triangle'); } },
  fence: { own: (d) => { for (const [i, hz] of [820, 1330, 2100].entries()) d.tone(hz, hz * 0.98, 0.28, 0.1, i * 0.01, 'triangle'); d.noise(0.16, 3000, 0.25, 1.4); } },
};

/** One against one or two against two with paddles, in some place. */
export class RallyScene extends StageScene<RallyView> {
  readonly athletes: readonly Athlete[];
  private readonly ball: Mesh;
  private readonly air: readonly Swoosh[];
  private readonly cues = [new RingCue(), new RingCue(), new RingCue(), new RingCue()];
  private hit = -1;
  private squash = 0;
  protected override sounds = RALLY_SOUNDS;

  constructor(readonly sky: Sky, place: Place, private readonly court: Court) {
    super(place);
    this.athletes = KITS.map((c, i) => {
      const a = new Athlete(i, c, READY, STROKES, i < 2 ? 0 : Math.PI);
      a.tool.add(paddle(court.walls, FACES[i]!));
      return a;
    });
    this.air = KITS.map(() => new Swoosh());
    const map = canvasTexture(256, 128, (g) => {
      g.fillStyle = court.walls ? '#d8f03c' : '#f4ee2a';
      g.fillRect(0, 0, 256, 128);
      if (court.walls) {
        g.strokeStyle = '#f8ffe0';
        g.lineWidth = 5;
        g.beginPath();
        for (let x = 0; x <= 256; x += 4) g.lineTo(x, 64 + 32 * Math.sin((x / 256) * Math.PI * 4));
        g.stroke();
      } else {
        g.fillStyle = '#6a6a1c';
        for (let y = 0; y < 5; y++) for (let x = 0; x < 9; x++) { g.beginPath(); g.arc(x * 28.5 + (y % 2) * 14, 16 + y * 24, 5, 0, 7); g.fill(); }
      }
    });
    this.ball = new Mesh(new SphereGeometry(BALL * 1.15, 24, 16), new MeshStandardMaterial({ ...(map ? { map } : { color: '#e8ee30' }), emissive: '#8a9a10', emissiveIntensity: 0.55, roughness: 0.7 }));
    this.ball.castShadow = true;
    this.ball.name = 'ball';
    this.root.add(this.ball, ...this.athletes.map((a) => a.group), ...this.air.map((a) => a.mesh), ...this.cues.map((c) => c.group));
  }

  override cut(): void {
    super.cut();
    this.hit = -1;
    for (const a of this.athletes) a.reset();
  }

  override onEvent(e: GameEvent): void {
    if (e.type === 'hit') {
      this.fx.onEvent(e);
      this.air[e.slot]?.hit(e.hard ? 'hard' : 'perfect');
      this.squash = 1;
    } else if (e.type === 'fx' && e.pos) {
      this.squash = 1;
      if (e.name === 'bounce') this.sparks.burst(new Vector3(e.pos.x, e.pos.y, e.pos.z), 5, 0.5, '#ffffff', 0.3);
      if (e.name === 'glass') this.sparks.burst(new Vector3(e.pos.x, e.pos.y, e.pos.z), 9, 0.9, '#dff6ff', 0.4);
    } else if (e.type === 'point') this.place.crowd?.clap();
    else if (e.type === 'match') this.place.crowd?.cheer();
  }

  protected draw(v: RallyView, dt: number): void {
    const look = v.phase === 'over' ? null : new Vector3(v.ball.x, v.ball.y, v.ball.z);
    if (v.hit !== this.hit) {
      this.hit = v.hit;
      this.fx.setTrail((v.shot && TRAIL[v.shot]) || '#ffffff');
    }
    let held: Vec3 | null = null;
    this.athletes.forEach((a, i) => {
      a.group.visible = v.there.includes(i);
      if (!a.group.visible) return this.air[i]!.update(null, dt);
      const serves = v.phase === 'serve' && v.server === i;
      const m = v.meets[i];
      a.show(v.bodies[i]!, dt, { at: look, meet: m ? new Vector3(m.x, m.y, m.z) : null, calm: 0.25, ...(serves && v.toss === null ? { add: HOLDS } : {}) });
      if (serves && (v.toss === null || v.toss < SERVE.drop - SERVE.sec)) held = a.hand('L').add(new Vector3(0, 0.03, 0));
      const u = a.clip ? a.u : 9;
      if (u > -0.14 && u < 0.2) {
        a.tool.updateWorldMatrix(true, false);
        const edge = (y: number): Vector3 => new Vector3(0, y, 0).applyMatrix4(a.tool.matrixWorld);
        this.air[i]!.update([edge(0.2), edge(0.4)], dt);
      } else this.air[i]!.update(null, dt);
    });
    const at: Vec3 = held ?? v.ball;
    const shown = v.phase !== 'over' && (v.phase !== 'point' || v.since < 1.7);
    this.ball.visible = shown;
    this.ball.position.set(at.x, at.y, at.z);
    if (v.phase === 'rally') { this.ball.rotation.x += dt * 9; this.ball.rotation.y += dt * 4; }
    this.squash *= Math.exp(-14 * dt);
    const q = this.squash;
    this.ball.scale.set(1 + q * 0.2, 1 - q * 0.25, 1 + q * 0.2);
    this.fx.update(shown && v.shot ? new Vector3(at.x, at.y, at.z) : null, dt);
    this.rings = v.rings;
    this.showRings(null);
  }

  private rings: RallyView['rings'] = [];
  /** Of the two halves of a split screen each shows its own; `side` null: all. */
  private showRings(side: 0 | 1 | null): void {
    const mine = this.rings.filter((r) => side === null || (r.slot < 2 ? 0 : 1) === side);
    this.cues.forEach((c, i) => { const r = mine[i]; c.show(r?.at ?? null, r?.in, r?.way, undefined, undefined, r?.word); });
  }

  override camera(view: unknown, dt: number, at?: View): CameraPose {
    this.showRings(at && at.camera !== 'broadcast' ? at.side : null);
    return super.camera(view, dt, at);
  }

  protected aim(v: RallyView, { side, camera, slot }: View): Aim {
    const { court } = this;
    if (v.phase === 'over' && v.winner !== null) {
      const h = v.winner ? -1 : 1;
      return { pos: v3(0.9 * h, 1.7, h * -0.9), look: v3(0, 1.05, h * 2.6), fov: 46, rate: 3 };
    }
    const half = side ? -1 : 1;
    const pair = (side ? [2, 3] : [0, 1]).filter((s) => v.there.includes(s));
    if (camera === 'broadcast') return { pos: v3(0, 6.2, court.z + 6.8), look: v3(0, 0.2, 0.4), fov: 42, rate: 3 };
    const own = pair.map((s) => v.bodies[s]!);
    const me = slot === undefined ? null : v.bodies[slot] ?? null;
    // As far back as whoever stands furthest back; and beside the one who looks.
    const deep = Math.max(...(me ? [me] : own).map((b) => b.z * half));
    const x = (me ?? { x: own.reduce((n, b) => n + b.x, 0) / own.length }).x;
    const z = Math.min(court.z + 0.4, Math.max(2, deep));
    const k = (z - 2) / (court.z - 1.6);
    return { pos: v3(x * 0.3, 3.9 + (court.walls ? 1.1 : 0.7) * k, half * (z + (court.walls ? 7 : 6.4))), look: v3(v.ball.x * 0.12, 0.5, half * (-0.7 + 1.6 * k)), fov: 42, rate: 2.2 };
  }
}
