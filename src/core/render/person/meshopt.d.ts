/** What we use of the simplifier that comes with three. */
declare module 'three/addons/libs/meshopt_simplifier.module.js' {
  export const MeshoptSimplifier: {
    ready: Promise<void>;
    simplifyWithAttributes(
      index: Uint32Array, at: Float32Array, atStride: number, more: Float32Array, moreStride: number, weights: number[],
      lock: Uint8Array | null, targetCount: number, targetError: number, flags?: ('LockBorder' | 'ErrorAbsolute' | 'Regularize')[],
    ): [Uint32Array, number];
    compactMesh(index: Uint32Array): [Uint32Array, number];
  };
}
