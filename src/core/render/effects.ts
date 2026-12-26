import {
  BufferAttribute, BufferGeometry, Color, DoubleSide, DynamicDrawUsage, Group, InstancedMesh, Matrix4, Mesh, MeshBasicMaterial, OctahedronGeometry, RingGeometry, Shape, ShapeGeometry, Vector3,
} from 'three';
import type { GameEvent, HitKind } from '../game.ts';
import { reducedMotion } from '../motion.ts';
import { createRng } from '../rng.ts';
import type { Vec3 } from '../vec.ts';
import { EXACT } from './kit.ts';
import { Swoosh, type Edge } from './swoosh.ts';

/** The trail: how long a point of it lasts, s; half its width at the ball, m; and its opacity there. */
const TRAIL = { life: 0.42, points: 128, soft: { half: 0.07, alpha: 0.5 }, hard: { half: 0.13, alpha: 0.9 } } as const;
const HOT = { tail: new Color('#ff5a1f'), head: new Color('#ffd23f') } as const;
const PINK = { tail: new Color('#ff3d9a'), head: new Color('#ffd0ea') } as const;
const PALE = new Color('#cfd6e6');
/** A drop's trail is dots: this long, half this wide, m, with gaps as long; drawn from points at most `step` apart. */
const DOTS = { color: new Color('#28b7ff'), length: 0.22, half: 0.085, step: 0.08 } as const;
const STAR = { life: 0.2, scale: 1.7, spin: 9 } as const;
/** Round the ball at the hit: how far it grows, m, and how much of it is seen. */
const RING = { life: 0.28, hard: { size: 1.15, alpha: 0.9 }, perfect: { size: 0.5, alpha: 0.65 } } as const;
const SPARKS = { pool: 40, hard: { n: 20, speed: 6 }, perfect: { n: 6, speed: 3.2 }, life: 0.45, gravity: 9 } as const;

/** `run`: the distance flown when the ball was here, m. */
interface TrailPoint { x: number; y: number; z: number; age: number; run: number }

function starShape(): Shape {
  const s = new Shape();
  for (let i = 0; i < 20; i++) {
    const r = i % 2 ? 0.2 : 0.55;
    const a = (i / 20) * Math.PI * 2;
    if (i === 0) s.moveTo(r, 0);
    else s.lineTo(Math.cos(a) * r, Math.sin(a) * r);
  }
  return s;
}

/**
 * What a hit looks like: a trail behind the ball that tells the kind of hit. A hard one also has a starburst, a ring, sparks, and the racket
 * leaves a streak; a perfect one a little of that.
 */
export class Effects {
  readonly group = new Group();

  private readonly geometry = new BufferGeometry();
  private readonly position = new BufferAttribute(new Float32Array(TRAIL.points * 6), 3).setUsage(DynamicDrawUsage);
  private readonly color = new BufferAttribute(new Float32Array(TRAIL.points * 8), 4).setUsage(DynamicDrawUsage);
  private readonly trail: Mesh;
  /** Oldest first. */
  private points: TrailPoint[] = [];
  private inPlay = false;
  private hot = false;
  private hitKind: HitKind | undefined;
  private readonly plain = new Color('#ffffff');

  private readonly star = new Mesh(
    new ShapeGeometry(starShape()),
    new MeshBasicMaterial({ color: '#ffd23f', transparent: true, depthWrite: false, side: DoubleSide, ...EXACT }),
  );
  private starAge: number = STAR.life;
  private starTurn = 0;

  private readonly ring = new Mesh(
    new RingGeometry(0.86, 1, 40),
    new MeshBasicMaterial({ color: '#ffffff', transparent: true, depthWrite: false, side: DoubleSide, ...EXACT }),
  );
  private ringAge: number = RING.life;
  private ringLook: { size: number; alpha: number } = RING.hard;

  private readonly swooshes = [0, 1, 2, 3].map(() => new Swoosh());

  private readonly sparks = new InstancedMesh(new OctahedronGeometry(0.05), new MeshBasicMaterial({ color: '#ffb02e', ...EXACT }), SPARKS.pool);
  private readonly bits = Array.from({ length: SPARKS.pool }, () => ({ at: new Vector3(), vel: new Vector3(), left: 0 }));
  private nextBit = 0;
  private readonly rng = createRng(11);

  private readonly along = new Vector3();
  private readonly side = new Vector3();
  private readonly matrix = new Matrix4();
  private readonly mix = new Color();

  constructor() {
    const index: number[] = [];
    for (let i = 0; i < TRAIL.points - 1; i++) index.push(i * 2, i * 2 + 1, i * 2 + 2, i * 2 + 1, i * 2 + 3, i * 2 + 2);
    this.geometry.setIndex(index);
    this.geometry.setAttribute('position', this.position);
    this.geometry.setAttribute('color', this.color);
    this.trail = new Mesh(this.geometry, new MeshBasicMaterial({ vertexColors: true, transparent: true, depthWrite: false, side: DoubleSide, ...EXACT }));
    this.trail.name = 'trail';
    this.star.name = 'star';
    this.ring.name = 'ring';
    this.sparks.name = 'sparks';
    this.trail.frustumCulled = this.sparks.frustumCulled = false; // their shapes change every frame
    this.group.add(this.trail, this.star, this.ring, this.sparks, ...this.swooshes.map((s) => s.mesh));
    this.clear();
  }

  setTrail(color: string): void {
    this.plain.set(color);
  }

  onEvent(e: GameEvent): void {
    if (e.type === 'hit') {
      // From the racket, even if the ball is already further on: a phone's swing can arrive a little late.
      this.points = [{ ...e.pos, age: 0, run: 0 }];
      this.inPlay = true;
      this.hot = e.hard;
      this.hitKind = e.kind;
      const how = e.hard ? 'hard' : e.quality === 'perfect' ? 'perfect' : null;
      this.swooshes[e.slot]?.hit(how);
      if (how) this.burst(e.pos, how);
    } else if (e.type === 'point' || e.type === 'toast' || e.type === 'match') {
      this.inPlay = false;
    }
  }

  /** The ball has not been on its way so far. */
  noTrail(): void { this.points = []; }

  /** Moves on by `dt`. `ball`: where it is now. Nothing here depends on who is looking: see `face`. */
  update(ball: Vec3 | null, dt: number): void {
    for (const p of this.points) p.age += dt;
    this.points = this.points.filter((p) => p.age < TRAIL.life);
    if (this.inPlay && ball) this.follow(ball, dt);
    if (this.points.length > TRAIL.points) this.points.splice(0, this.points.length - TRAIL.points);
    this.trail.visible = this.points.length > 1;
    this.drawStar(dt);
    this.drawRing(dt);
    this.drawSparks(dt);
  }

  /** Where the racket of `slot` is now, while it is swung: once a frame. */
  swing(slot: number, edge: Edge | null, dt: number): void { this.swooshes[slot]?.update(edge, dt); }

  /** Turns the flat shapes to a camera at `eye`: before each picture, if a frame has several. */
  face(eye: Vector3): void {
    if (this.trail.visible) this.drawTrail(eye);
    if (this.ring.visible) this.ring.lookAt(eye);
    if (!this.star.visible) return;
    this.star.lookAt(eye);
    this.star.rotateZ(this.starTurn);
  }

  /** Adds the ball's new place; for dots, also the places in between, so that they are as sharp at any frame rate. */
  private follow(ball: Vec3, dt: number): void {
    const last = this.points.at(-1);
    const far = last ? Math.hypot(ball.x - last.x, ball.y - last.y, ball.z - last.z) : 0;
    const n = last && this.hitKind === 'drop' ? Math.min(Math.max(1, Math.ceil(far / DOTS.step)), 32) : 1;
    for (let i = 1; i <= n; i++) {
      const k = i / n;
      const from = last ?? { ...ball, run: 0 };
      this.points.push({
        x: from.x + (ball.x - from.x) * k, y: from.y + (ball.y - from.y) * k, z: from.z + (ball.z - from.z) * k,
        age: dt * (1 - k), run: from.run + far * k,
      });
    }
  }

  clear(): void {
    this.points = [];
    this.inPlay = false;
    this.starAge = STAR.life;
    this.ringAge = RING.life;
    for (const s of this.swooshes) s.clear();
    for (const b of this.bits) b.left = 0;
    this.trail.visible = this.star.visible = this.ring.visible = this.sparks.visible = false;
  }

  /** A ribbon through the points, turned to the camera, narrowing and fading towards its old end. */
  private drawTrail(eye: Vector3): void {
    const pts = this.points;
    const look = this.hot || this.hitKind === 'save' ? TRAIL.hard : TRAIL.soft;
    const dots = this.hitKind === 'drop';
    this.side.set(1, 0, 0);
    pts.forEach((p, i) => {
      const a = pts[Math.max(i - 1, 0)]!;
      const b = pts[Math.min(i + 1, pts.length - 1)]!;
      this.along.set(b.x - a.x, b.y - a.y, b.z - a.z).cross({ x: eye.x - p.x, y: eye.y - p.y, z: eye.z - p.z });
      if (this.along.lengthSq() > 1e-10) this.side.copy(this.along).normalize(); // else keep the last direction
      const k = 1 - p.age / TRAIL.life;
      const w = dots ? DOTS.half * Math.sqrt(k) : look.half * k;
      const { side } = this;
      this.position.setXYZ(i * 2, p.x + side.x * w, p.y + side.y * w, p.z + side.z * w);
      this.position.setXYZ(i * 2 + 1, p.x - side.x * w, p.y - side.y * w, p.z - side.z * w);
      const c = this.trailColor(i / (pts.length - 1));
      // By the distance flown, so the dots stay where they were left.
      const alpha = !dots ? look.alpha * k : Math.floor(p.run / DOTS.length) % 2 ? 0 : 0.95 * Math.sqrt(k);
      this.color.setXYZW(i * 2, c.r, c.g, c.b, alpha);
      this.color.setXYZW(i * 2 + 1, c.r, c.g, c.b, alpha);
    });
    this.position.needsUpdate = this.color.needsUpdate = true;
    this.geometry.setDrawRange(0, (pts.length - 1) * 6);
  }

  /** `k`: 0 at the trail's old end, 1 at the ball. */
  private trailColor(k: number): Color {
    if (this.hitKind === 'drop') return DOTS.color;
    if (this.hitKind === 'offBalance') return PALE;
    const blend = this.hitKind === 'save' ? PINK : this.hot ? HOT : null;
    return blend ? this.mix.lerpColors(blend.tail, blend.head, k ** 2) : this.plain; // mostly the tail's colour
  }

  private burst(at: Vec3, how: 'hard' | 'perfect'): void {
    this.star.position.set(at.x, at.y, at.z);
    this.ring.position.copy(this.star.position);
    this.starAge = how === 'hard' && !reducedMotion() ? 0 : STAR.life;
    this.ringAge = 0;
    this.ringLook = RING[how];
    const { n, speed } = SPARKS[how];
    for (let i = 0; i < n; i++) {
      const b = this.bits[this.nextBit]!;
      this.nextBit = (this.nextBit + 1) % SPARKS.pool;
      b.at.set(at.x, at.y, at.z);
      b.vel.set(this.rng() - 0.5, this.rng() - 0.3, this.rng() - 0.5).normalize().multiplyScalar(speed * (0.4 + this.rng()));
      b.left = SPARKS.life;
    }
  }

  private drawStar(dt: number): void {
    this.star.visible = this.starAge < STAR.life;
    if (!this.star.visible) return;
    const k = this.starAge / STAR.life;
    this.starTurn = this.starAge * STAR.spin;
    this.star.scale.setScalar(STAR.scale * (0.5 + 0.5 * k));
    (this.star.material as MeshBasicMaterial).opacity = 1 - k;
    this.starAge += dt;
  }

  private drawRing(dt: number): void {
    this.ring.visible = this.ringAge < RING.life;
    if (!this.ring.visible) return;
    const k = this.ringAge / RING.life;
    this.ring.scale.setScalar(this.ringLook.size * (0.25 + 0.75 * (1 - (1 - k) ** 3)));
    this.ring.material.opacity = this.ringLook.alpha * (1 - k) ** 1.5;
    this.ringAge += dt;
  }

  private drawSparks(dt: number): void {
    this.sparks.visible = this.bits.some((b) => b.left > 0);
    if (!this.sparks.visible) return;
    this.bits.forEach((b, i) => {
      b.left = Math.max(0, b.left - dt);
      b.vel.y -= SPARKS.gravity * dt;
      b.at.addScaledVector(b.vel, dt);
      const s = b.left / SPARKS.life;
      this.sparks.setMatrixAt(i, this.matrix.makeScale(s, s, s).setPosition(b.at));
    });
    this.sparks.instanceMatrix.needsUpdate = true;
  }
}
