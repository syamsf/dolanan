import { BoxGeometry, BufferAttribute, BufferGeometry, Group, Mesh } from 'three';
import { matte } from '../../../core/render/kit.ts';
import { PLAYER_COLORS } from '../../../core/render/player.ts';
import { ground } from '../flight.ts';
import type { ArcheryView } from '../match.ts';
import { ArrowMesh, GOLD } from './bow.ts';

/** From its middle up, down and to the sides, m. */
const SIZE = { up: 0.34, down: 0.46, side: 0.3 } as const;
/** How it comes down: m/s, and how far and how fast it swings, m, rad and rad/s. */
const FALL = { speed: 1.5, aside: 0.35, tilt: 0.7, swing: 4.5 } as const;
const TILT = 0.25;

/** Half of the diamond, with a fold in the middle so that both halves take the light their own way. */
function half(side: 1 | -1): BufferGeometry {
  const [top, end, wing] = [[0, SIZE.up, 0], [0, -SIZE.down, 0], [side * SIZE.side, 0.06, -0.07]];
  const g = new BufferGeometry().setAttribute('position', new BufferAttribute(new Float32Array((side > 0 ? [top, end, wing] : [top, wing, end]).flat()), 3));
  g.computeVertexNormals();
  return g;
}

/** The kite that hides at a target; with the arrow in it, it flutters down. */
export class KiteMesh {
  readonly group = new Group();
  private readonly arrow = new ArrowMesh();

  constructor() {
    this.group.name = 'kite';
    const tail = matte('#f4f6f8', 0.7);
    this.group.add(new Mesh(half(-1), matte('#ffd21f', 0.6)), new Mesh(half(1), matte('#f2542d', 0.6)));
    for (const i of [0, 1, 2]) {
      const bow = new Mesh(new BoxGeometry(0.13, 0.05, 0.02), tail);
      bow.position.set(i % 2 ? 0.05 : -0.05, -SIZE.down - 0.1 - i * 0.13, 0);
      bow.rotation.z = i % 2 ? 0.5 : -0.5;
      this.group.add(bow);
    }
    this.arrow.group.position.z = -0.35;
    this.group.add(this.arrow.group);
  }

  update({ kite, slot, golden }: ArcheryView): void {
    this.group.visible = kite !== null;
    if (!kite) return;
    const { pos, hit } = kite;
    const t = hit ?? 0;
    const swing = Math.sin(t * FALL.swing);
    const low = Math.min(pos.y, ground(pos.z) + 0.25);
    this.group.position.set(pos.x + swing * FALL.aside, Math.max(low, pos.y - t * FALL.speed), pos.z);
    this.group.rotation.set(0, Math.atan2(-pos.x, -pos.z), TILT + swing * FALL.tilt);
    this.arrow.show(golden ? GOLD : PLAYER_COLORS[slot]!, golden);
    this.arrow.group.visible = hit !== null;
  }
}
