import { CylinderGeometry, Group, Mesh, MeshStandardMaterial, SphereGeometry, Vector3 } from 'three';
import { LANE } from '../lane.ts';

const HOLES = [[-0.022, -0.012], [0.022, -0.012], [0, 0.036]] as const;

/** A bowling ball about its middle: its colour, three finger holes and a yellow band, which shows how it rolls. */
export function ballMesh(color: string, shadow = true): { group: Group; paint: MeshStandardMaterial } {
  const group = new Group();
  const paint = new MeshStandardMaterial({ color, roughness: 0.12, metalness: 0.05 });
  const ball = new Mesh(new SphereGeometry(LANE.ball, 32, 24), paint);
  ball.castShadow = shadow;
  const dark = new MeshStandardMaterial({ color: '#16213a', roughness: 0.9 });
  const hole = new CylinderGeometry(0.0125, 0.0125, 0.01, 14);
  for (const [x, z] of HOLES) {
    const m = new Mesh(hole, dark);
    const out = new Vector3(x, LANE.ball, z).normalize();
    m.position.copy(out).multiplyScalar(LANE.ball - 0.003);
    m.quaternion.setFromUnitVectors(new Vector3(0, 1, 0), out);
    group.add(m);
  }
  const band = new Mesh(new SphereGeometry(LANE.ball + 0.0008, 32, 6, 0, 2 * Math.PI, 1.75, 0.22), new MeshStandardMaterial({ color: '#ffd21f', roughness: 0.2 }));
  band.rotation.z = 0.6;
  group.add(ball, band);
  return { group, paint };
}
