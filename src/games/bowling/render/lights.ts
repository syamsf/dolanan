import {
  AdditiveBlending, Color, ConeGeometry, DirectionalLight, DoubleSide, Group, HemisphereLight, Mesh, MeshBasicMaterial, SpotLight, type Object3D,
} from 'three';
import { canvasTexture } from '../../../core/render/kit.ts';
import { ease, mix, smooth } from '../../../core/render/figure/pose.ts';
import { LANE } from '../lane.ts';

/** Warm lamps over a warm floor. */
const ROOM = { sky: '#fff6ea', ground: '#e0bd94', power: 1.8 } as const;
const LAMP = '#ffdfb4';
/** For the last frame: how much of the light is left, of what shines by itself, and how fast it goes, per s. */
const DIM = { room: 0.2, lamps: 0.32, paint: 0.2, sign: 0.5, rate: 2.2 } as const;
const SPOT = { color: '#fff1d6', bowler: 9, pins: 9, beam: 0.16 } as const;

interface Lamp { light: { intensity: number }; full: number; left: number }

/** Marks what is painted to look lit, so that it goes dark too: `left` is how much of it stays. */
export function lit(o: Object3D, left: number = DIM.paint): void {
  o.userData.lit = left;
}
export const SIGN_LEFT = DIM.sign;

/** The light of the hall. It goes down for the last frame, and spotlights come on over the bowler and the pins. */
export class Lights {
  readonly group = new Group();
  private readonly lamps: Lamp[] = [];
  private readonly spots: { light: SpotLight; full: number }[] = [];
  private readonly paints: { paint: MeshBasicMaterial; color: Color; left: number }[] = [];
  private readonly beam: Mesh<ConeGeometry, MeshBasicMaterial>;
  private k = 0;

  /** `hall`: whatever in it is marked as lit goes dark with the lamps. */
  constructor(hall: Object3D) {
    const room = new HemisphereLight(ROOM.sky, ROOM.ground, ROOM.power);
    this.group.add(room);
    this.lamps.push({ light: room, full: ROOM.power, left: DIM.room });
    // One light for the bowler and one for the pins: a single one would have to spread its shadows over the whole lane.
    this.lamp(3, 5, 1, 4, 2);
    this.lamp(1.5, -LANE.head + 4.5, -LANE.head, 2.2, 1.7);
    this.spot([0.4, 5.2, 0.6], [0, 0.6, 2.4], 0.34, SPOT.bowler);
    this.spot([0, 4.6, -LANE.head + 5], [0, 0.1, -LANE.head - 0.3], 0.2, SPOT.pins);
    this.beam = beamMesh();
    this.group.add(this.beam);
    hall.traverse((o) => {
      const left = o.userData.lit as number | undefined;
      const paint = (o as Mesh).material;
      if (left !== undefined && paint instanceof MeshBasicMaterial && !this.paints.some((p) => p.paint === paint)) this.paints.push({ paint, color: paint.color.clone(), left });
    });
  }

  private lamp(x: number, z: number, at: number, reach: number, power: number): void {
    const l = new DirectionalLight(LAMP, power);
    l.position.set(x, 7, z);
    l.target.position.set(0, 0, at);
    l.castShadow = true;
    l.shadow.mapSize.set(2048, 2048);
    l.shadow.normalBias = 0.02;
    l.shadow.bias = -0.0003;
    Object.assign(l.shadow.camera, { left: -reach, right: reach, top: reach, bottom: -reach, near: 1, far: 16 });
    this.group.add(l, l.target);
    this.lamps.push({ light: l, full: power, left: DIM.lamps });
  }

  private spot(from: [number, number, number], to: [number, number, number], angle: number, full: number): void {
    // There from the start, dark: a new light would stop the picture while the materials are made again.
    const l = new SpotLight(SPOT.color, 0, 0, angle, 0.45, 0);
    l.position.set(...from);
    l.target.position.set(...to);
    this.group.add(l, l.target);
    this.spots.push({ light: l, full });
  }

  /** What comes next is another match: at once. */
  cut(): void {
    this.set(0);
  }

  /** How much of the light of the room there is now, 0..1. */
  get left(): number { return mix(1, DIM.room, this.k); }

  update(last: boolean, dt: number): void {
    const to = last ? 1 : 0;
    if (this.k === to) return;
    const k = mix(this.k, to, ease(DIM.rate, dt));
    this.set(Math.abs(k - to) < 0.004 ? to : k);
  }

  private set(k: number): void {
    this.k = k;
    for (const { light, full, left } of this.lamps) light.intensity = full * mix(1, left, k);
    // The spotlights only once it has gone dark.
    const on = smooth((k - 0.55) / 0.35);
    for (const { light, full } of this.spots) light.intensity = full * on;
    for (const { paint, color, left } of this.paints) paint.color.copy(color).multiplyScalar(mix(1, left, k));
    this.beam.visible = on > 0;
    this.beam.material.opacity = SPOT.beam * on;
  }
}

/** The light that can be seen in the air over the bowler. */
function beamMesh(): Mesh<ConeGeometry, MeshBasicMaterial> {
  const map = canvasTexture(4, 128, (g) => {
    const fade = g.createLinearGradient(0, 0, 0, 128);
    fade.addColorStop(0, '#fff');
    fade.addColorStop(1, '#000');
    g.fillStyle = fade;
    g.fillRect(0, 0, 4, 128);
  });
  const beam = new Mesh(
    new ConeGeometry(1.5, 5, 40, 1, true),
    new MeshBasicMaterial({ color: SPOT.color, ...(map ? { map } : {}), transparent: true, opacity: 0, blending: AdditiveBlending, depthWrite: false, side: DoubleSide, toneMapped: false }),
  );
  beam.position.set(0, 2.5, 2.6);
  beam.visible = false;
  return beam;
}
