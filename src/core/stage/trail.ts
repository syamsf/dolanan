import { Group, Mesh, MeshBasicMaterial, SphereGeometry, type Vector3 } from 'three';

/** Dots behind something that flies, smaller and paler the older they are. For a scene with several of them: with one, Effects does it. */
export class Trail {
  readonly group = new Group(); private dots: Mesh<SphereGeometry, MeshBasicMaterial>[]; private was: Vector3[] = [];
  constructor(readonly r: number, private n = 16) { const g = new SphereGeometry(1, 10, 8); this.dots = Array.from({ length: n }, (_, i) => { const o = new Mesh(g, new MeshBasicMaterial({ transparent: true, opacity: 0.5 * (1 - i / n) ** 1.4, depthWrite: false, toneMapped: false })); o.visible = false; this.group.add(o); return o; }); }
  clear(): void { this.was = []; for (const d of this.dots) d.visible = false; }
  put(at: Vector3 | null, color: string, strong = 1): void { if (!at) { this.was.pop(); if (this.was.length) this.was.pop(); } else { const last = this.was[0]; if (last && last.distanceTo(at) > 3) this.was = []; this.was.unshift(at.clone()); if (this.was.length > this.n) this.was.pop(); } this.dots.forEach((d, i) => { const p = this.was[i]; d.visible = !!p && i > 0; if (p) { d.position.copy(p); d.scale.setScalar(this.r * (1 - i / this.n) * 0.95); d.material.color.set(color); d.material.opacity = 0.55 * strong * (1 - i / this.n) ** 1.3; } }); }
}
