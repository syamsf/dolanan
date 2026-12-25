import { Group, type Material, Mesh, MeshStandardMaterial } from 'three';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';
import { boxMesh, canvasTexture, matte } from '../../../core/render/kit.ts';
import { smooth } from '../../../core/render/figure/pose.ts';
import { disposeTree } from '../../../core/render/dispose.ts';
import { BLOCK, blockX, COURSES, type Block } from '../course.ts';

/** They come up out of the lane one after the other as a turn begins, s. */
const RISE = { sec: 0.35, apart: 0.12 } as const;
const STILL = { paint: '#ff7a3d', mark: '#fff3df' } as const;
const SLIDES = { paint: '#7b52e0', mark: '#ffd21f' } as const;

/** Slanted stripes, or for one that slides arrows to both sides. */
function face({ paint, mark }: { paint: string; mark: string }, wide: number, slides: boolean): Material {
  const across = Math.max(64, Math.round(wide * 512));
  const map = canvasTexture(across, 154, (g) => {
    g.fillStyle = paint;
    g.fillRect(0, 0, across, 154);
    g.strokeStyle = g.fillStyle = mark;
    g.lineWidth = 15;
    g.lineCap = g.lineJoin = 'round';
    if (!slides) {
      for (let x = -154; x < across + 154; x += 52) {
        g.beginPath();
        g.moveTo(x, 118);
        g.lineTo(x + 60, 36);
        g.stroke();
      }
      return;
    }
    for (const s of [-1, 1]) {
      const at = across / 2 + s * (across / 2 - 30);
      g.beginPath();
      g.moveTo(at - s * 18, 48);
      g.lineTo(at, 77);
      g.lineTo(at - s * 18, 106);
      g.stroke();
    }
  });
  return new MeshStandardMaterial({ ...(map ? { map } : { color: paint }), roughness: 0.35 });
}

function blockMesh(b: Block): Mesh {
  const look = b.slide ? SLIDES : STILL;
  const side = new MeshStandardMaterial({ color: look.paint, roughness: 0.35 });
  const front = face(look, b.wide, b.slide !== undefined);
  const mesh = new Mesh(new RoundedBoxGeometry(b.wide, BLOCK.high, BLOCK.thick, 3, 0.03).translate(0, BLOCK.high / 2, 0), [side, side, side, side, front, front]);
  mesh.castShadow = mesh.receiveShadow = true;
  mesh.rotation.y = b.turn ?? 0;
  mesh.position.z = b.z;
  return mesh;
}

/** What stands on the lane in a frame with obstacles, and its reflection. */
export class Blocks {
  readonly group = new Group();
  readonly twin = new Group();
  private no: number | null = null;
  private shown: { block: Block; mesh: Mesh; twin: Mesh }[] = [];

  /** `rising`: how long ago the turn began, s, while they come up; null once they are. */
  update(course: { no: number; t: number } | null, rising: number | null): void {
    if ((course?.no ?? null) !== this.no) this.build(course?.no ?? null);
    if (!course) return;
    this.shown.forEach(({ block, mesh, twin }, i) => {
      const up = rising === null ? 1 : Math.max(0.01, smooth((rising - i * RISE.apart) / RISE.sec));
      for (const m of [mesh, twin]) {
        m.position.x = blockX(block, course.t);
        m.scale.y = up;
      }
    });
  }

  private build(no: number | null): void {
    this.no = no;
    for (const g of [this.group, this.twin]) {
      disposeTree(g);
      g.clear();
    }
    this.shown = (no === null ? [] : COURSES[no]!).map((block) => {
      const mesh = blockMesh(block);
      const twin = mesh.clone();
      this.group.add(mesh);
      this.twin.add(twin);
      if (block.slide) this.group.add(railMesh(block));
      return { block, mesh, twin };
    });
  }
}

/** The groove a block slides in, as far as it goes. */
function railMesh({ x, z, wide, slide }: Block): Mesh {
  const m = boxMesh(wide + 2 * slide!.far, 0.004, 0.035, matte('#3a2a63', 0.5), x, 0.001, z);
  m.renderOrder = 2;
  return m;
}
