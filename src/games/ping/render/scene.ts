import { BoxGeometry, CylinderGeometry, Group, Mesh, MeshStandardMaterial, SphereGeometry, Vector3 } from 'three';
import type { View } from '../../../core/follow.ts';
import type { CameraPose, GameEvent, SoundCue } from '../../../core/game.ts';
import { boxMesh, canvasTexture, matte, surface } from '../../../core/render/kit.ts';
import { buildNet } from '../../../core/render/net.ts';
import { Athlete } from '../../../core/render/person/athlete.ts';
import { TEAM_COLORS } from '../../../core/render/player.ts';
import { Swoosh } from '../../../core/render/swoosh.ts';
import { RingCue } from '../../../core/stage/ring.ts';
import { StageScene, type Aim } from '../../../core/stage/scene.ts';
import { v3 } from '../../../core/vec.ts';
import { SERVE, type PingView } from '../match.ts';
import { TABLE, type Spin } from '../path.ts';
import { hall, HALL_SKY } from './place.ts';
import { BAT, READY, STROKES } from './strokes.ts';

/** The colour of the ball says how it spins. */
export const SPIN_COLORS: Readonly<Record<Spin, string>> = { top: '#ff7a1a', back: '#2f86ff', side: '#b05cff', flat: '#ffffff' };
/** One's own player stands before what one has to see. */
const SEE_THROUGH = 0.42;

const SOUNDS: Readonly<Record<string, SoundCue>> = {
  tok: { own: (d) => { d.tone(1250, 900, 0.06, 0.35, 0, 'triangle'); d.noise(0.03, 3200, 0.35, 1.5); } }, tick: { own: (d) => d.tone(1750, 1500, 0.035, 0.18, 0, 'triangle') },
  smash: { own: (d) => { d.tone(900, 260, 0.12, 0.4, 0, 'triangle'); d.noise(0.12, 2400, 0.7, 0.8); } },
};

function table(): Group {
  const g = new Group();
  const top = canvasTexture(512, 920, (c) => {
    c.fillStyle = '#1b56a0';
    c.fillRect(0, 0, 512, 920);
    c.strokeStyle = '#fff';
    c.lineWidth = 14;
    c.strokeRect(7, 7, 498, 906);
    c.lineWidth = 4;
    c.beginPath();
    c.moveTo(256, 0);
    c.lineTo(256, 920);
    c.stroke();
  });
  const [edge, leg] = [matte('#153a66', 0.5), matte('#f4f6f8', 0.4)];
  const slab = new Mesh(new BoxGeometry(TABLE.wide * 2, 0.05, TABLE.half * 2), [edge, edge, surface(top, '#1b56a0', 0.28), edge, edge, edge]);
  slab.position.y = TABLE.high - 0.025;
  slab.castShadow = slab.receiveShadow = true;
  g.add(slab, boxMesh(1.2, 0.09, 0.09, leg, 0, 0.5, 0.85), boxMesh(1.2, 0.09, 0.09, leg, 0, 0.5, -0.85));
  for (const x of [-0.55, 0.55]) for (const z of [-0.95, 0.95]) g.add(boxMesh(0.07, TABLE.high - 0.05, 0.07, leg, x, (TABLE.high - 0.05) / 2, z, true));
  const net = buildNet({ width: TABLE.wide * 2 + 0.3, top: 0.17, depth: 0.15, tape: 0.02, postHeight: 0.18 });
  net.position.y = TABLE.high;
  for (const o of net.children.slice(2)) o.scale.set(0.3, 1, 0.6);
  g.add(net);
  return g;
}

function bat(): Group {
  const g = new Group();
  const face = (color: string, z: number): Mesh => {
    const o = new Mesh(new CylinderGeometry(0.1, 0.1, 0.008, 40).rotateX(Math.PI / 2), matte(color, 0.5));
    o.position.set(0, BAT, z);
    o.scale.y = 1.06;
    o.castShadow = true;
    return o;
  };
  const wood = face('#e2b678', 0);
  wood.scale.set(1.03, 1.09, 1.4);
  g.add(face('#e0311f', 0.008), face('#1d2230', -0.008), wood, boxMesh(0.034, 0.13, 0.028, matte('#c08a4a', 0.5), 0, 0.02, 0, true));
  return g;
}

class PingScene extends StageScene<PingView> {
  readonly sky = HALL_SKY;
  readonly athletes = [0, 2].map((slot, i) => new Athlete(slot, TEAM_COLORS[i as 0 | 1], READY, STROKES, i * Math.PI));
  private readonly ball = new Mesh(new SphereGeometry(TABLE.ball, 24, 16), new MeshStandardMaterial({ color: '#ffffff', emissive: '#ffffff', emissiveIntensity: 0.35, roughness: 0.4 }));
  private readonly air = [new Swoosh(), new Swoosh()];
  private readonly cues = [new RingCue(), new RingCue()];
  private squash = 0;
  private hit = -1;
  private now: PingView | null = null;
  protected override sounds = SOUNDS;

  constructor() {
    super(hall());
    for (const a of this.athletes) a.tool.add(bat());
    this.ball.castShadow = true;
    this.ball.name = 'ball';
    this.root.add(table(), this.ball, ...this.athletes.map((a) => a.group), ...this.air.map((a) => a.mesh), ...this.cues.map((c) => c.group));
  }

  override cut(): void {
    super.cut();
    this.hit = -1;
    for (const a of this.athletes) a.reset();
  }

  override onEvent(e: GameEvent): void {
    if (e.type === 'hit') {
      this.fx.onEvent(e);
      this.air[e.slot ? 1 : 0]!.hit(e.hard ? 'hard' : 'perfect');
      this.squash = 1;
    } else if (e.type === 'fx' && e.name === 'tick' && e.pos) {
      this.squash = 1;
      this.sparks.burst(new Vector3(e.pos.x, e.pos.y, e.pos.z), 5, 0.6, SPIN_COLORS[this.now?.spin ?? 'flat'], 0.3);
    } else if (e.type === 'point') this.place.crowd?.clap();
    else if (e.type === 'match') this.place.crowd?.cheer();
  }

  protected draw(v: PingView, dt: number): void {
    this.now = v;
    if (v.hit !== this.hit) {
      this.hit = v.hit;
      this.fx.setTrail(v.smash ? '#ffd21f' : SPIN_COLORS[v.spin]);
    }
    const look = v.phase === 'over' ? null : new Vector3(v.ball.x, v.ball.y, v.ball.z);
    let at = new Vector3(v.ball.x, v.ball.y, v.ball.z);
    this.athletes.forEach((a, i) => {
      const serves = v.phase === 'serve' && v.server === i;
      const m = v.meets[i as 0 | 1];
      a.show(v.bodies[i as 0 | 1], dt, { at: look, meet: m ? new Vector3(m.x, m.y, m.z) : null, calm: 0.25, ...(serves && v.toss === null ? { add: { lx: 0.18, lz: -0.05, lg: -0.2 } } : {}) });
      if (serves && (v.toss === null || v.toss < -SERVE.up)) at = a.hand('L').add(new Vector3(0, 0.05, 0));
      const u = a.clip ? a.u : 9;
      if (u > -0.14 && u < 0.2) {
        a.tool.updateWorldMatrix(true, false);
        const edge = (y: number): Vector3 => new Vector3(0, y, 0).applyMatrix4(a.tool.matrixWorld);
        this.air[i]!.update([edge(0.09), edge(0.28)], dt);
      } else this.air[i]!.update(null, dt);
    });
    this.squash *= Math.exp(-14 * dt);
    const q = this.squash;
    const shown = v.phase !== 'over' && (v.phase !== 'point' || v.since < 1.6);
    this.ball.visible = shown;
    this.ball.position.copy(at);
    this.ball.scale.set(1 + q * 0.25, 1 - q * 0.3, 1 + q * 0.25);
    const m = this.ball.material as MeshStandardMaterial;
    m.emissive.set(SPIN_COLORS[v.spin]);
    m.emissiveIntensity = v.phase === 'rally' && v.spin !== 'flat' ? 0.75 : 0.3;
    this.fx.update(shown && v.phase === 'rally' ? at : null, dt);
  }

  /** What is only for this picture: whose rings, and which player is in the way of it. */
  override camera(view: unknown, dt: number, at?: View): CameraPose {
    const v = view as PingView;
    const side = at && at.camera !== 'broadcast' ? at.side : null;
    const mine = v.rings.filter((r) => side === null || (r.slot ? 1 : 0) === side);
    this.cues.forEach((c, i) => { const r = mine[i]; c.show(r?.at ?? null, r?.in, r?.way, 0.26, 0.75, r?.word); });
    const behind = v.phase !== 'over' && (v.phase !== 'point' || v.since < 0.5);
    this.athletes.forEach((a, i) => a.ghost(behind && side === i ? SEE_THROUGH : 1));
    return super.camera(view, dt, at);
  }

  protected aim(v: PingView, { side, camera }: View): Aim {
    if (v.phase === 'over' && v.winner !== null) {
      const h = v.winner ? -1 : 1;
      return { pos: v3(0.9 * h, 1.6, h * -0.35), look: v3(0, 1.12, h * 2.4), fov: 46, rate: 3 };
    }
    if (camera === 'broadcast') return { pos: v3(3.9, 2.7, 4.3), look: v3(0, 0.8, -0.1), fov: 40, rate: 3 };
    const h = side ? -1 : 1;
    const me = v.bodies[side];
    // On half a screen there is less room beside one's own player: from higher up, over their head.
    const narrow = camera === 'half';
    return { pos: v3(me.x * 0.45 + (narrow ? 0.42 : 0.24) * h, narrow ? 2.75 : 2.2, (narrow ? 4.1 : 4.25) * h), look: v3(v.ball.x * 0.1, narrow ? 0.8 : 0.9, -0.35 * h), fov: narrow ? 47 : 42, rate: 4 };
  }
}

export const createPingScene = (): PingScene => new PingScene();
export type { PingScene };
