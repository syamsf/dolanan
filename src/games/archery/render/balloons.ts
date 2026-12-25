import { BoxGeometry, ConeGeometry, Group, Mesh, MeshBasicMaterial, PlaneGeometry, SphereGeometry } from 'three';
import { canvasTexture, EXACT, FONT, matte } from '../../../core/render/kit.ts';
import type { Vec3 } from '../../../core/vec.ts';
import { balloonAt, type Target } from '../course.ts';
import type { ArcheryView } from '../match.ts';

const COUNT = 5;
/** By their points, in the colours of the target's rings, and of the words on them. */
const COLORS: Record<number, { ball: string; words: string }> = { 5: { ball: '#2f8fe0', words: '#ffffff' }, 8: { ball: '#e83a2b', words: '#ffffff' }, 10: { ball: '#ffc814', words: '#3a2500' } };
export const balloonColor = (points: number): string => COLORS[points]!.ball;

function wordsOn(points: number): MeshBasicMaterial {
  const map = canvasTexture(128, 128, (g) => {
    g.fillStyle = COLORS[points]!.words;
    g.font = `800 92px ${FONT}`;
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    g.fillText(String(points), 64, 70);
  });
  return new MeshBasicMaterial({ ...(map ? { map } : {}), transparent: true, depthWrite: false, ...EXACT });
}

/** The balloons, each on a string from the grass, with their points on them. */
export class Balloons {
  readonly group = new Group();
  private readonly ball = new SphereGeometry(1, 28, 20);
  private readonly words = Object.fromEntries(Object.keys(COLORS).map((p) => [p, wordsOn(Number(p))]));
  private readonly all = Array.from({ length: COUNT }, () => {
    const paint = matte('#ffffff', 0.28);
    const [skin, knot, words, string] = [
      new Mesh(this.ball, paint), new Mesh(new ConeGeometry(0.05, 0.07, 10), paint),
      new Mesh(new PlaneGeometry(1.05, 1.05), this.words[5]), new Mesh(new BoxGeometry(0.012, 1, 0.012), matte('#f4f6f8', 0.8)),
    ];
    skin.castShadow = true;
    const one = new Group().add(skin, knot, words);
    one.name = 'balloon';
    return { one, paint, skin, knot, words, string };
  });

  constructor() {
    this.group.name = 'balloons';
    this.group.visible = false;
    for (const { one, string } of this.all) this.group.add(one, string);
  }

  /** Where one of them is now. */
  at(v: Pick<ArcheryView, 'spec' | 'clock' | 'wind'>, i: number): Vec3 { return balloonAt(v.spec, i, v.clock, v.wind); }

  stand(t: Target): void {
    this.group.visible = t.balloons !== undefined;
    t.balloons?.forEach(({ r, points }, i) => {
      const b = this.all[i]!;
      b.paint.color.set(balloonColor(points));
      b.skin.scale.setScalar(r);
      b.knot.position.y = -r - 0.02;
      b.words.material = this.words[points]!;
      b.words.scale.setScalar(r);
      b.words.position.z = r + 0.01;
    });
  }

  /** The points are to be read from `eye`. */
  face(eye: Vec3): void {
    if (this.group.visible) for (const { one } of this.all) one.lookAt(eye.x, eye.y, eye.z);
  }

  update(v: ArcheryView): void {
    if (!this.group.visible) return;
    this.all.forEach(({ one, string }, i) => {
      const { r } = v.spec.balloons![i]!;
      one.visible = string.visible = !v.popped.includes(i);
      if (!one.visible) return;
      const at = this.at(v, i);
      one.position.set(at.x, at.y, at.z);
      // The string is tied to the grass where the balloon would be without any wind.
      const foot = balloonAt(v.spec, i, v.clock, 0);
      const [dx, dz, high] = [at.x - foot.x, at.z - foot.z, at.y - r - 0.05];
      string.position.set(foot.x + dx / 2, high / 2, foot.z + dz / 2);
      string.scale.y = Math.hypot(dx, dz, high);
      string.rotation.set(Math.atan2(dz, high), 0, -Math.atan2(dx, high));
    });
  }
}
