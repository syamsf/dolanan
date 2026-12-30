import { BufferAttribute, BufferGeometry, Color, DoubleSide, Mesh, MeshBasicMaterial } from 'three';
import { PLAYER_COLORS } from '../../../core/render/player.ts';
import { LANE } from '../lane.ts';
import type { BowlingView } from '../match.ts';

/** A point every so far along the lane, m, so many at most, and how wide the path is drawn, m. */
const EVERY = 0.25;
const MOST = Math.ceil(LANE.head / EVERY) + 2;
const HALF = 0.035;
/** Further than this from one picture to the next the ball was not watched but skipped, m. */
const SKIPPED = 2.5;
/** How well it is seen: behind the ball, and while the same player aims the next one. */
const SEEN = { live: 0.75, before: 0.4 } as const;

interface Point { x: number; z: number }

/** The way each player's last ball went, drawn on the lane: behind the ball, and again while they aim the next one. */
export class Trail {
  readonly mesh: Mesh<BufferGeometry, MeshBasicMaterial>;
  private readonly paths = new Map<number, Point[]>();
  private readonly at = new BufferAttribute(new Float32Array(MOST * 2 * 3), 3);
  private rolling = false;

  constructor() {
    const geo = new BufferGeometry();
    geo.setAttribute('position', this.at);
    geo.setIndex(Array.from({ length: MOST - 1 }, (_, i) => [0, 1, 2, 1, 3, 2].map((k) => i * 2 + k)).flat());
    this.mesh = new Mesh(geo, new MeshBasicMaterial({ transparent: true, depthWrite: false, side: DoubleSide, toneMapped: false }));
    this.mesh.frustumCulled = false; // its shape changes all the time
    this.mesh.renderOrder = 2;
    this.mesh.position.y = 0.004;
    this.mesh.visible = false;
  }

  /** The points of the last ball of `slot`, the first one nearest the player. */
  path(slot: number): readonly Point[] {
    return this.paths.get(slot) ?? [];
  }

  clear(): void {
    this.paths.clear();
    this.rolling = false;
    this.mesh.visible = false;
  }

  update(v: BowlingView): void {
    if (v.phase === 'roll' && v.rolling) this.follow(v.slot, v.rolling.pos);
    else this.rolling = false;
    const aiming = v.phase === 'aim' && !v.quick;
    const points = this.path(v.slot);
    this.mesh.visible = points.length > 1 && (aiming || v.phase === 'roll' || v.phase === 'show');
    if (!this.mesh.visible) return;
    this.mesh.material.opacity = aiming ? SEEN.before : SEEN.live;
    this.mesh.material.color = new Color(v.items?.golden && v.phase !== 'aim' ? '#ffd21f' : PLAYER_COLORS[v.slot]!);
    points.forEach(({ x, z }, i) => {
      this.at.setXYZ(i * 2, x - HALF, 0, z);
      this.at.setXYZ(i * 2 + 1, x + HALF, 0, z);
    });
    this.at.needsUpdate = true;
    this.mesh.geometry.setDrawRange(0, (points.length - 1) * 6);
  }

  private follow(slot: number, { x, y, z }: { x: number; y: number; z: number }): void {
    if (!this.rolling) this.paths.set(slot, []);
    this.rolling = true;
    const points = this.paths.get(slot)!;
    const last = points.at(-1);
    // On the lane only: not in the gutter, nor among the pins.
    if (z < -LANE.head || y < LANE.ball / 2 || points.length >= MOST) return;
    if (last && last.z - z > SKIPPED) points.length = 0;
    else if (last && last.z - z < EVERY) return;
    points.push({ x, z });
  }
}
