import { InstancedMesh, SkinnedMesh, Texture, type Light, type LightShadow, type Material, type Mesh, type Object3D } from 'three';

/** Frees the GPU resources of everything under `root`; a swapped-out scene is never drawn again. */
export function disposeTree(root: Object3D): void {
  root.traverse((o) => {
    const m = o as Mesh;
    (o as Light & { shadow?: LightShadow }).shadow?.dispose();
    if (o instanceof InstancedMesh) o.dispose();
    if (o instanceof SkinnedMesh) o.skeleton.dispose();
    m.geometry?.dispose();
    const mats: Material[] = Array.isArray(m.material) ? m.material : m.material ? [m.material] : [];
    for (const mat of mats) {
      for (const v of Object.values(mat)) if (v instanceof Texture) v.dispose();
      mat.dispose();
    }
  });
}
