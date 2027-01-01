import { ConeGeometry, CylinderGeometry, Group, MeshStandardMaterial, PlaneGeometry, type Mesh } from 'three';
import { cloth, mesh } from '../../../core/render/around.ts';
import { chalk, kampung } from '../../../core/render/kampung.ts';
import { boxMesh, canvasTexture, FONT, matte, surface } from '../../../core/render/kit.ts';
import type { Place } from '../../../core/stage/scene.ts';
import { LANES, S } from '../rules.ts';

const smooth = (x: number): number => { const k = Math.min(1, Math.max(0, x)); return k * k * (3 - 2 * k); };
/** Where they begin, towards us: both ways to play it end at the same place. */
const Z0 = 5.2;
export const startOf = (relay: boolean): number => (relay ? Z0 + S.leg * 2 + S.apart - S.long - 1.4 : Z0);
export const longOf = (relay: boolean): number => (relay ? S.leg * 2 + S.apart : S.long);
const wideOf = (relay: boolean): number => (relay ? 1.9 : 2.6);

/** The field, with people beside the course and behind its end. */
export const field = (): Place => kampung([{ x: -4.8, z: startOf(false) - S.long / 2, turn: Math.PI / 2, long: 11, rows: 2 }, { x: 0, z: startOf(false) - S.long - 6.2, turn: 0, long: 10, rows: 2 }]);

/** The lanes, the finish with its ribbon, and what is on the way. */
export class Course {
  readonly group = new Group();
  private readonly cones = new Group();
  private readonly wild = new Group();
  private readonly flags: Mesh[] = [];
  private readonly tape: [Mesh, Mesh];
  private torn: number | null = null;

  constructor(relay: boolean) {
    const [z0, long, edge, lanes] = [startOf(relay), longOf(relay), wideOf(relay), relay ? 2 : 4];
    const end = z0 - long;
    this.group.add(chalk([
      ...Array.from({ length: lanes + 1 }, (_, i) => [-edge + (i * edge * 2) / lanes, z0 - long / 2, 0.05, long] as const), [0, z0, edge * 2, 0.1], [0, end, edge * 2, 0.18],
      ...(relay ? [[0, z0 - S.leg, edge * 2, 0.08], [0, z0 - S.leg - S.apart, edge * 2, 0.08]] as const : []),
    ]));
    const post = matte('#cfa95a');
    for (const s of [-1, 1]) this.group.add(mesh(new CylinderGeometry(0.045, 0.055, 3.1, 8), post, s * (edge + 0.25), 1.55, end));
    const map = canvasTexture(1024, 150, (g) => {
      g.fillStyle = '#d8202f';
      g.fillRect(0, 0, 1024, 150);
      g.fillStyle = '#ffffff';
      g.font = `900 116px ${FONT}`;
      g.textAlign = 'center';
      g.textBaseline = 'middle';
      g.fillText('FINISH', 512, 80);
    });
    this.group.add(mesh(new PlaneGeometry(edge * 2 + 0.5, 0.55), surface(map, '#d8202f', 0.8), 0, 2.8, end, false));
    const ribbon = (s: number): Mesh => mesh(new PlaneGeometry(edge + 0.2, 0.09, 16, 1).translate((-s * (edge + 0.2)) / 2, 0, 0), cloth({ color: '#ffd21f' }, 'x', 0.02), s * (edge + 0.2), 1.02, end);
    this.tape = [ribbon(-1), ribbon(1)];
    this.group.add(...this.tape, this.cones, this.wild);
    if (!relay) this.sets(z0, edge);
  }
  private sets(z0: number, edge: number): void {
    const [red, white] = [matte('#ff6a1f', 0.6), matte('#ffffff', 0.6)];
    const turn = S.wave / 4;
    for (const x of LANES) for (let k = 0; turn + (k * S.wave) / 2 < S.long - 1; k++) {
      const c = new Group().add(mesh(new ConeGeometry(0.13, 0.4, 18), red, 0, 0.2, 0), mesh(new CylinderGeometry(0.066, 0.092, 0.08, 18), white, 0, 0.22, 0), boxMesh(0.32, 0.03, 0.32, red, 0, 0.015, 0, true));
      c.position.set(x + (k % 2 ? 0.16 : -0.16), 0, z0 - turn - (k * S.wave) / 2);
      this.cones.add(c);
    }
    const [from, to] = S.plank;
    const [mid, deep] = [z0 - (from + to) / 2, to - from];
    this.wild.add(boxMesh(edge * 2, 0.02, deep - 0.3, new MeshStandardMaterial({ color: '#4b7f9c', roughness: 0.12, metalness: 0.1 }), 0, 0.006, mid)); // a ditch full of water
    for (const x of LANES) {
      this.wild.add(boxMesh(0.6, 0.06, deep + 0.3, matte('#b98a4e', 0.7), x, 0.035, mid, true));
      for (const s of [-1, 1]) this.wild.add(boxMesh(0.68, 0.08, 0.12, matte('#8a5f3c'), x, 0.04, mid + s * (deep / 2 + 0.05)));
    }
    for (const z of [S.gust[0], (S.gust[0] + S.gust[1]) / 2, S.gust[1]]) for (const s of [-1, 1]) {
      const f = mesh(new PlaneGeometry(0.8, 0.42, 12, 4).translate(0.4, 0, 0), cloth({ color: s < 0 ? '#2f86ff' : '#12a594' }, 'x', 0.16), s * (edge + 0.35), 1.6, z0 - z, false);
      this.flags.push(f);
      this.wild.add(mesh(new CylinderGeometry(0.025, 0.03, 1.9, 8), matte('#f4f6f8'), s * (edge + 0.35), 0.95, z0 - z), f);
    }
  }
  shows(way: string): void { this.cones.visible = way === 'cones'; this.wild.visible = way === 'wild'; }
  /** `torn`: s since the first one was over the line, or null; `windy`: it blows. */
  update(dt: number, time: number, torn: boolean, windy: boolean): void {
    this.torn = torn ? (this.torn ?? 0) + dt : null;
    const t = this.torn ?? 0;
    this.tape.forEach((o, i) => {
      o.rotation.z = (i ? 1 : -1) * 1.35 * smooth(t / 0.7);
      o.rotation.y = (i ? -1 : 1) * 0.5 * Math.sin(Math.min(1, t / 0.5) * Math.PI);
    });
    for (const f of this.flags) f.rotation.y = Math.sin(time * 2.3 + f.position.z) * 0.14 * (windy ? 1 : 0.5);
  }
}
