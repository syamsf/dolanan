import { CircleGeometry, CylinderGeometry, DoubleSide, Group, Mesh, MeshLambertMaterial, TorusGeometry } from 'three';

/** The badminton racket, held at the end of a player's arm: its +y points forward (-z). Light and long. */
export function buildRacket(): Group {
  const grip = new MeshLambertMaterial({ color: '#2a2d33' });
  const metal = new MeshLambertMaterial({ color: '#d6401f', emissive: '#4a1408' });
  const racket = new Group();
  racket.position.y = -0.55;
  racket.rotation.x = -Math.PI / 2;
  const handle = new Mesh(new CylinderGeometry(0.02, 0.02, 0.22, 8), grip);
  handle.position.y = 0.11;
  const shaft = new Mesh(new CylinderGeometry(0.01, 0.01, 0.4, 6), metal);
  shaft.position.y = 0.42;
  const frame = new Mesh(new TorusGeometry(0.11, 0.014, 6, 24), metal);
  frame.rotation.y = Math.PI / 2; // vertical face
  frame.scale.y = 1.3;
  frame.position.y = 0.76;
  const strings = new Mesh(
    new CircleGeometry(0.11, 20),
    new MeshLambertMaterial({ color: '#ffffff', emissive: '#777777', transparent: true, opacity: 0.35, side: DoubleSide }),
  );
  strings.rotation.y = Math.PI / 2;
  strings.scale.y = 1.3;
  strings.position.y = 0.76;
  racket.add(handle, shaft, frame, strings);
  for (const m of [handle, shaft, frame]) m.castShadow = true;
  return racket;
}
