import { CapsuleGeometry, Group, Mesh, SphereGeometry } from 'three';
import { boxMesh, matte } from '../../../core/render/kit.ts';
import { COURT } from '../court.ts';

/** The umpire in a high chair beside the net. */
export function buildUmpire(): Group {
  const group = new Group();
  const x = -COURT.doublesHalfWidth - 1.6;
  const white = matte('#f4f6f8');
  for (const a of [-0.35, 0.35]) for (const b of [-0.35, 0.35]) group.add(boxMesh(0.07, 1.8, 0.07, white, x + a, 0.9, b, true));
  group.add(boxMesh(0.95, 0.1, 0.95, white, x, 1.8, 0, true), boxMesh(0.1, 0.8, 0.95, matte('#e2462f'), x - 0.45, 2.2, 0, true));
  const body = new Mesh(new CapsuleGeometry(0.2, 0.35, 4, 10), matte('#51617a'));
  body.position.set(x - 0.05, 2.2, 0);
  const head = new Mesh(new SphereGeometry(0.17, 12, 10), matte('#c68a5e'));
  head.position.set(x - 0.05, 2.72, 0);
  body.castShadow = head.castShadow = true;
  group.add(body, head);
  return group;
}
