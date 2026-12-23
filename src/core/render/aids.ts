import {
  CircleGeometry, DoubleSide, Group, Mesh, MeshBasicMaterial, PlaneGeometry, RingGeometry, Shape, ShapeGeometry,
  type BufferGeometry, type Object3D,
} from 'three';
import type { Aids } from '../aids.ts';
import type { CorePlayerView } from '../game.ts';

/** Outer radius of the inner ring, m. The closing ring is this times its scale. */
const RING_R = 0.235;
const RING_FADE_IN = 0.2; // s
const TONES = { far: '#ffffff', near: '#ffe14d', now: '#5dff7a' } as const;
/** Colours as given, whatever the scene's fog and tone mapping. */
const EXACT = { toneMapped: false, fog: false } as const;
const LANDING_Y = 0.022; // just above the court lines
const WARN_Y = 2.75; // centre of the warning, m above the player's feet

/** Drawn over everything, players included: `order` stacks these on each other. */
function overlay(geo: BufferGeometry, color: string, order: number, opacity = 1): Mesh<BufferGeometry, MeshBasicMaterial> {
  const m = new Mesh(geo, new MeshBasicMaterial({ color, transparent: true, opacity, depthTest: false, depthWrite: false, side: DoubleSide, ...EXACT }));
  m.renderOrder = order;
  return m;
}

function onFloor(geo: BufferGeometry): Mesh<BufferGeometry, MeshBasicMaterial> {
  const m = new Mesh(geo, new MeshBasicMaterial({ color: '#fff27a', transparent: true, opacity: 0.85, depthWrite: false, side: DoubleSide, ...EXACT }));
  m.rotation.x = -Math.PI / 2;
  return m;
}

/** An upright triangle, `r` from its centre to each corner. */
function triangle(r: number): ShapeGeometry {
  const s = new Shape();
  for (let i = 0; i < 3; i++) {
    const a = Math.PI / 2 + (i * Math.PI * 2) / 3;
    if (i === 0) s.moveTo(Math.cos(a) * r, Math.sin(a) * r);
    else s.lineTo(Math.cos(a) * r, Math.sin(a) * r);
  }
  s.closePath();
  return new ShapeGeometry(s);
}

/** Draws the play aids: the timing ring, the landing spot and the smash warning. Shared by every game. */
export class AidsMesh {
  readonly group = new Group();
  private readonly ring = new Group();
  private readonly outer = overlay(new RingGeometry(RING_R * 0.88, RING_R, 56), TONES.far, 11);
  private readonly inner = overlay(new RingGeometry(RING_R * 0.85, RING_R, 44), TONES.far, 11);
  /** Shown in the perfect moment only, so the cue isn't colour alone. */
  private readonly fill = overlay(new CircleGeometry(RING_R * 0.85, 40), TONES.now, 10, 0.4);
  private readonly landing = new Group();
  private readonly warn = new Group();
  private t = 0;
  private ringAge = 0;

  constructor() {
    this.outer.name = 'ring-outer';
    this.inner.name = 'ring-inner';
    this.fill.name = 'ring-fill';
    this.ring.name = 'ring';
    this.ring.add(this.fill, this.inner, this.outer);

    this.landing.name = 'landing';
    this.landing.add(onFloor(new RingGeometry(0.3, 0.4, 40)), onFloor(new CircleGeometry(0.1, 20)));

    this.warn.name = 'warn';
    const bar = overlay(new PlaneGeometry(0.075, 0.2), '#ffffff', 14);
    bar.position.y = 0.04;
    const dot = overlay(new CircleGeometry(0.045, 16), '#ffffff', 14);
    dot.position.y = -0.12;
    this.warn.add(overlay(triangle(0.48), '#ffffff', 12), overlay(triangle(0.38), '#ff3b30', 13), bar, dot);

    this.group.add(this.ring, this.landing, this.warn);
    this.update(null, [], this.group, 0);
  }

  /** Show `aids` this frame; null hides everything. */
  update(aids: Aids | null, players: CorePlayerView[], camera: Object3D, dt: number): void {
    this.t += dt;

    const ring = aids?.ring ?? null;
    this.ring.visible = ring !== null;
    this.ringAge = ring ? this.ringAge + dt : 0;
    if (ring) {
      this.ring.position.set(ring.pos.x, ring.pos.y, ring.pos.z);
      this.ring.quaternion.copy(camera.quaternion);
      this.outer.scale.setScalar(ring.scale);
      this.fill.visible = ring.tone === 'now';
      for (const m of [this.outer, this.inner]) {
        m.material.color.set(TONES[ring.tone]);
        m.material.opacity = Math.min(1, this.ringAge / RING_FADE_IN);
      }
    }

    const landing = aids?.landing ?? null;
    this.landing.visible = landing !== null;
    if (landing) {
      this.landing.position.set(landing.x, LANDING_Y, landing.z);
      this.landing.scale.setScalar(1 + Math.sin(this.t * 9) * 0.12);
    }

    const smasher = players.find((p) => p.slot === aids?.warn);
    this.warn.visible = smasher !== undefined;
    if (smasher) {
      this.warn.position.set(smasher.pos.x, WARN_Y, smasher.pos.z);
      this.warn.quaternion.copy(camera.quaternion);
      this.warn.scale.setScalar(1 + Math.sin(this.t * 22) * 0.08);
    }
  }
}
