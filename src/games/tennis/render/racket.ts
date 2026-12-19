import { CircleGeometry, CylinderGeometry, DoubleSide, Group, Mesh, MeshLambertMaterial, TorusGeometry } from 'three';

/** The tennis racket, held at the end of a player's arm: its +y points forward (-z). */
export function buildRacket(): Group {
  const grip = new MeshLambertMaterial({ color: '#6b7078' });
  const racket = new Group();
  racket.position.y = -0.55;
  racket.rotation.x = -Math.PI / 2;
  const handle = new Mesh(new CylinderGeometry(0.035, 0.035, 0.4, 8), grip);
  handle.position.y = 0.2;
  // a big, light frame with a faint string face so the racket reads from the far camera
  const frameMat = new MeshLambertMaterial({ color: '#f4f1e8', emissive: '#555248' });
  const frame = new Mesh(new TorusGeometry(0.24, 0.03, 8, 28), frameMat);
  frame.rotation.y = Math.PI / 2; // vertical face
  frame.scale.y = 1.25;
  frame.position.y = 0.66;
  const strings = new Mesh(
    new CircleGeometry(0.24, 24),
    new MeshLambertMaterial({ color: '#ffffff', emissive: '#777777', transparent: true, opacity: 0.35, side: DoubleSide }),
  );
  strings.rotation.y = Math.PI / 2;
  strings.scale.y = 1.25;
  strings.position.y = 0.66;
  racket.add(handle, frame, strings);
  for (const m of [handle, frame]) m.castShadow = true;
  return racket;
}
