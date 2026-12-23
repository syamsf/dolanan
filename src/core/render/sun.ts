import { DirectionalLight } from 'three';

/** The scene's one shadow-casting light. `reach`: half the size of the area around the court that gets shadows, m. */
export function sunLight(color: string, intensity: number, from: [number, number, number], reach: { x: number; z: number }): DirectionalLight {
  const sun = new DirectionalLight(color, intensity);
  sun.position.set(...from);
  sun.castShadow = true;
  sun.shadow.mapSize.set(2048, 2048);
  sun.shadow.bias = -0.0004;
  sun.shadow.normalBias = 0.03;
  Object.assign(sun.shadow.camera, { left: -reach.x, right: reach.x, top: reach.z, bottom: -reach.z, near: 1, far: 50 });
  return sun;
}
