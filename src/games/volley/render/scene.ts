import { Mesh, MeshBasicMaterial, RingGeometry, SphereGeometry, Vector3 } from 'three';
import type { View } from '../../../core/follow.ts';
import type { CameraPose, GameEvent, SoundCue } from '../../../core/game.ts';
import { canvasTexture, surface } from '../../../core/render/kit.ts';
import { buildNet } from '../../../core/render/net.ts';
import { Athlete } from '../../../core/render/person/athlete.ts';
import { TEAM_COLORS } from '../../../core/render/player.ts';
import { RingCue } from '../../../core/stage/ring.ts';
import { StageScene, type Aim } from '../../../core/stage/scene.ts';
import { v3 } from '../../../core/vec.ts';
import type { VolleyView } from '../match.ts';
import { COURT } from '../rules.ts';
import { beach, BEACH_SKY } from './place.ts';
import { READY, STROKES } from './strokes.ts';

export const KITS = [TEAM_COLORS[0], '#ffb02e', TEAM_COLORS[1], '#12a594'] as const;
const SOUNDS: Readonly<Record<string, SoundCue>> = {
  bop: { own: (d) => { d.tone(260, 150, 0.12, 0.4); d.noise(0.06, 700, 0.3); } }, set: { own: (d) => { d.tone(420, 330, 0.09, 0.22); d.noise(0.05, 1300, 0.16); } },
  spike: { own: (d) => { d.tone(200, 70, 0.16, 0.6); d.noise(0.14, 1500, 0.6, 0.8, 0, 500); } }, block: { own: (d) => { d.tone(160, 60, 0.16, 0.6); d.noise(0.1, 900, 0.5); } },
  bounce: 'bounce', land: { own: (d) => d.tone(110, 60, 0.1, 0.25) }, touch: 'bump', quick: { fanfare: 0 }, saved: 'bump',
};
/** The free hands hold the ball before a serve. */
const HOLDS = { rx: -0.08, lx: 0.08, ry: 0.12, ly: 0.12 } as const;

class VolleyScene extends StageScene<VolleyView> {
  readonly sky = BEACH_SKY;
  readonly athletes = KITS.map((c, i) => new Athlete(i, c, READY, STROKES, i < 2 ? 0 : Math.PI));
  private readonly ball: Mesh;
  private readonly cues = [new RingCue(), new RingCue(), new RingCue()];
  /** Whose ball it is next: a ring at their feet. */
  private readonly marks = KITS.map((color) => new Mesh(new RingGeometry(0.4, 0.5, 48).rotateX(-Math.PI / 2), new MeshBasicMaterial({ color, transparent: true, opacity: 0.8, depthWrite: false })));
  private squash = 0;
  protected override sounds = SOUNDS;

  constructor() {
    super(beach({ x: COURT.x, z: COURT.z }));
    const map = canvasTexture(512, 256, (g) => {
      g.fillStyle = '#ffffff';
      g.fillRect(0, 0, 512, 256);
      for (let i = 0; i < 6; i++) {
        g.fillStyle = i % 2 ? '#ff6a2b' : '#1d4b6e';
        g.beginPath();
        g.moveTo(i * 86, 0);
        g.bezierCurveTo(i * 86 + 70, 80, i * 86 - 30, 170, i * 86 + 30, 256);
        g.lineTo(i * 86 + 72, 256);
        g.bezierCurveTo(i * 86 + 12, 170, i * 86 + 112, 80, i * 86 + 42, 0);
        g.fill();
      }
    });
    this.ball = new Mesh(new SphereGeometry(COURT.ball, 32, 22), surface(map, '#ffffff', 0.45));
    this.ball.castShadow = true;
    this.ball.name = 'ball';
    this.root.add(buildNet({ width: COURT.x * 2 + 0.9, top: COURT.net, depth: 0.95, tape: 0.07, postHeight: 2.45 }), this.ball, ...this.athletes.map((a) => a.group), ...this.marks, ...this.cues.map((c) => c.group));
  }

  override cut(): void {
    super.cut();
    for (const a of this.athletes) a.reset();
  }

  override onEvent(e: GameEvent): void {
    if (e.type === 'hit') { this.fx.onEvent(e); this.squash = 1; } else if (e.type === 'point') this.place.crowd?.clap();
    else if (e.type === 'match') this.place.crowd?.cheer();
    else if (e.type === 'fx' && e.pos) {
      const at = new Vector3(e.pos.x, e.pos.y, e.pos.z);
      if (e.name === 'bounce') this.squash = 1;
      if (e.name === 'land') this.sparks.burst(at.setY(0.03), 7, 0.8, '#ffffff', 0.3);
      if (e.name === 'block' || e.name === 'touch') this.sparks.burst(at, 14, 1.6, '#ffffff', 0.5);
      if (e.name === 'saved') { this.sparks.burst(at, 14, 1.6, '#ffffff', 0.6); this.place.crowd?.clap(); }
    }
  }

  protected draw(v: VolleyView, dt: number): void {
    const ball = new Vector3(v.ball.x, v.ball.y, v.ball.z);
    const look = v.phase === 'over' ? null : ball;
    const holds = v.phase === 'serve' && (v.toss === null || v.toss < 0);
    this.athletes.forEach((a, i) => {
      const m = v.meets[i];
      a.show(v.bodies[i]!, dt, { at: look, meet: m ? new Vector3(m.x, m.y, m.z) : ball, calm: 0.3, ...(holds && v.server === i ? { add: HOLDS } : {}) });
      if (holds && v.server === i) ball.copy(a.hand('R')).add(a.hand('L')).multiplyScalar(0.5).add(new Vector3(0, 0.03, i < 2 ? -0.03 : 0.03));
      const mark = this.marks[i]!;
      mark.visible = v.phase === 'rally' && v.who === i;
      mark.position.set(a.x, 0.014, a.z);
      mark.scale.setScalar(1 + 0.06 * Math.sin(this.time * 9));
    });
    this.squash *= Math.exp(-12 * dt);
    const q = this.squash;
    this.ball.visible = v.phase !== 'over';
    this.ball.position.copy(ball);
    this.ball.scale.set(1 + q * 0.22, 1 - q * 0.28, 1 + q * 0.22);
    if (v.phase === 'rally') this.ball.rotation.x += dt * (v.hard ? 20 : 5);
    this.fx.setTrail(v.hard ? '#ffd21f' : '#ffffff');
    this.fx.update(this.ball.visible && v.phase === 'rally' ? ball : null, dt);
  }

  override camera(view: unknown, dt: number, at?: View): CameraPose {
    const side = at && at.camera !== 'broadcast' ? at.side : null;
    const mine = (view as VolleyView).rings.filter((r) => side === null || (r.slot < 2 ? 0 : 1) === side);
    this.cues.forEach((c, i) => { const r = mine[i]; c.show(r?.at ?? null, r?.in, r?.way, 0.5, 0.85, r?.word); });
    return super.camera(view, dt, at);
  }

  protected aim(v: VolleyView, { side, camera, slot }: View): Aim {
    if (v.phase === 'over' && v.winner !== null) {
      const w = v.winner ? -1 : 1;
      return { pos: v3(0.2 * w, 1.55, w * 0.35), look: v3(0, 1.12, w * 3.6), fov: camera === 'half' ? 64 : 50, rate: 3 };
    }
    const up = Math.max(0, v.ball.y - 2.8) * 0.2;
    if (camera === 'broadcast') return { pos: v3(8.2, 4.2 + up, 6.6), look: v3(0, 1.3 + up, 0), fov: 40, rate: 3 };
    const h = side ? -1 : 1;
    const own = slot ?? (side ? 2 : 0);
    if (v.phase === 'serve' && v.server === own) return { pos: v3(1.35 * h, 2.35 + up, 9.5 * h), look: v3(0.25 * h, 1.62 + up, 0), fov: 42, rate: 3 };
    const jumps = v.who === own && v.next === 'spike' && v.bodies[own]!.air > 0;
    return { pos: v3(v.bodies[own]!.x * 0.3, (jumps ? 3.05 : 2.95) + up, (jumps ? 7.5 : 8.4) * h), look: v3(v.ball.x * 0.24, 1.48 + up, -0.4 * h), fov: 42, rate: 3 };
  }
}
export const createVolleyScene = (): VolleyScene => new VolleyScene();
