import {
  BoxGeometry, CircleGeometry, Color, CylinderGeometry, DoubleSide, Group, HemisphereLight, Mesh, MeshBasicMaterial, MeshPhysicalMaterial, MeshStandardMaterial, PlaneGeometry, PointLight, SphereGeometry, SpotLight, TorusGeometry, Vector2, Vector3,
} from 'three';
import { canvasTexture } from '../../../core/render/kit.ts';
import { EDGE } from './loose.ts';
import type { MaskId } from '../rules.ts';
import { mask } from './masks.ts';
import { angleOf, farOf, nth, turned, type Seats, type Who } from './seats.ts';
import { TOP } from './sitter.ts';
import { BRASS, glow, lathe, paint, solid, WOOD } from './things.ts';

const stoolOf = (): Group => new Group().add(solid(new CylinderGeometry(0.2, 0.17, 0.05, 28), WOOD, [0, 0.44, 0]), solid(new CylinderGeometry(0.05, 0.12, 0.42, 16), WOOD, [0, 0.21, 0]));

export type Draw = (g: CanvasRenderingContext2D) => void;

/** A shadow on the cloth: cut out of leather, with light through the holes. Without a canvas there is nothing to see. */
export function shadow(draw: Draw, w: number, h: number, dark = 0.86): Mesh<PlaneGeometry, MeshBasicMaterial> {
  const map = canvasTexture(512, 768, (g) => {
    g.fillStyle = g.strokeStyle = '#1c0a1c';
    g.lineCap = g.lineJoin = 'round';
    draw(g);
  });
  return new Mesh(new PlaneGeometry(w, h), new MeshBasicMaterial({ map, transparent: true, depthWrite: false, fog: false, opacity: map ? dark : 0 }));
}
/** The mountain leaf that opens and closes a shadow play. */
const HILL: Draw = (g) => {
  g.beginPath();
  g.moveTo(256, 20);
  g.bezierCurveTo(300, 200, 470, 330, 440, 520);
  g.bezierCurveTo(425, 610, 370, 640, 330, 650);
  g.lineTo(182, 650);
  g.bezierCurveTo(142, 640, 87, 610, 72, 520);
  g.bezierCurveTo(42, 330, 212, 200, 256, 20);
  g.fill();
  g.fillRect(249, 640, 14, 128);
  g.globalCompositeOperation = 'destination-out';
  g.lineWidth = 7;
  g.beginPath();
  g.moveTo(256, 600);
  g.lineTo(256, 190);
  for (let i = 0; i < 6; i++) for (const s of [1, -1]) {
    const [y, w] = [250 + i * 55, s * (34 + i * 17)];
    g.moveTo(256, y + 46);
    g.quadraticCurveTo(256 + w, y + 40, 256 + w, y);
  }
  g.stroke();
  for (const s of [-1, 1]) for (let i = 0; i < 4; i++) {
    g.beginPath();
    g.arc(256 + s * (70 + i * 26), 560 - i * 34, 11, 0, 7);
    g.fill();
  }
};
export const PUPPET: Draw = (g) => {
  g.beginPath(); // the head, with its high hair
  g.moveTo(236, 180);
  g.lineTo(120, 214);
  g.lineTo(196, 236);
  g.quadraticCurveTo(208, 262, 246, 262);
  g.quadraticCurveTo(330, 250, 322, 170);
  g.quadraticCurveTo(350, 90, 280, 40);
  g.quadraticCurveTo(300, 100, 262, 120);
  g.quadraticCurveTo(232, 140, 236, 180);
  g.fill();
  g.beginPath(); // the body
  g.moveTo(262, 250);
  g.lineTo(286, 300);
  g.quadraticCurveTo(366, 330, 336, 420);
  g.quadraticCurveTo(400, 500, 372, 640);
  g.lineTo(180, 640);
  g.quadraticCurveTo(206, 520, 246, 430);
  g.quadraticCurveTo(204, 340, 246, 300);
  g.fill();
  g.lineWidth = 17; // the arms
  g.beginPath();
  g.moveTo(236, 318);
  g.lineTo(150, 420);
  g.lineTo(64, 330);
  g.moveTo(330, 330);
  g.lineTo(416, 446);
  g.lineTo(446, 330);
  g.stroke();
  g.lineWidth = 5; // the rods they are moved with
  g.beginPath();
  g.moveTo(64, 330);
  g.lineTo(96, 760);
  g.moveTo(272, 620);
  g.lineTo(272, 768);
  g.stroke();
  g.globalCompositeOperation = 'destination-out';
  for (let i = 0; i < 5; i++) {
    g.beginPath();
    g.arc(284, 450 + i * 40, 26 + i * 5, 0.2, 2.9);
    g.stroke();
  }
};

const planks = (): MeshStandardMaterial => {
  const map = canvasTexture(1024, 1024, (g) => {
    for (let i = 0; i < 32; i++) {
      g.fillStyle = ['#3b2536', '#44293a', '#382233', '#40283a'][i % 4]!;
      g.fillRect(0, i * 32, 1024, 31);
    }
  });
  return new MeshStandardMaterial({ roughness: 0.85, ...(map ? { map } : { color: '#3f2737' }) });
};
/** Dark wood with two rings of gold and a wreath between them. */
const tableTop = (): MeshPhysicalMaterial => {
  const map = canvasTexture(1024, 1024, (g) => {
    g.fillStyle = '#160b0c';
    g.fillRect(0, 0, 1024, 1024);
    for (let i = 0; i < 260; i++) {
      const y = (i * 397) % 1024;
      g.strokeStyle = `rgba(${i % 2 ? '0,0,0' : '84,44,34'},${0.05 + (i % 7) * 0.014})`;
      g.lineWidth = 1 + (i % 4);
      g.beginPath();
      g.moveTo(0, y);
      g.bezierCurveTo(300, y + 14, 700, y - 16, 1024, y + 6);
      g.stroke();
    }
    g.strokeStyle = '#6d4a1c';
    g.lineWidth = 7;
    for (const r of [488, 170]) {
      g.beginPath();
      g.arc(512, 512, r, 0, 7);
      g.stroke();
    }
    g.lineWidth = 4;
    for (let i = 0; i < 24; i++) {
      const a = (i / 24) * Math.PI * 2;
      g.beginPath();
      g.ellipse(512 + Math.cos(a) * 200, 512 + Math.sin(a) * 200, 24, 11, a, 0, 7);
      g.stroke();
    }
  });
  return new MeshPhysicalMaterial({ roughness: 0.7, specularIntensity: 0.22, ...(map ? { map } : { color: '#160b0c' }) });
};
const CLOTH = { w: 7.4, h: 3.1, y: 1.62, z: -3 } as const;
type Lit = readonly (readonly [number, string])[];
const NIGHT_CLOTH: Lit = [[0, '#ffe9ad'], [0.35, '#f4b257'], [0.75, '#a8481f'], [1, '#3b1430']];
/** When the sun comes up behind it. */
const MORNING_CLOTH: Lit = [[0, '#fffaf0'], [0.35, '#ffd9c6'], [0.75, '#a9bfe6'], [1, '#5f7ab8']];
const cloth = (colors: Lit): Mesh<PlaneGeometry, MeshBasicMaterial> => {
  const map = canvasTexture(1024, 460, (g) => {
    const r = g.createRadialGradient(512, 210, 20, 512, 230, 560);
    for (const [at, color] of colors) r.addColorStop(at, color);
    g.fillStyle = r;
    g.fillRect(0, 0, 1024, 460);
    g.fillStyle = 'rgba(80,20,30,.55)';
    g.fillRect(0, 0, 1024, 26);
    g.fillRect(0, 436, 1024, 24);
  });
  const o = new Mesh(new PlaneGeometry(CLOTH.w, CLOTH.h), new MeshBasicMaterial({ fog: false, map }));
  o.position.set(0, CLOTH.y, CLOTH.z);
  return o;
};

/** How large the mask on the cloth is, and where. */
const MASK = { size: 3.1, two: 2.2, apart: 0.8, y: 1.72, z: CLOTH.z - 0.42 } as const;
const FULL = { spot: 30, sky: 0.7, back: 8, cloth: 0.88 } as const;
/** The hanging lamp shines there, along the table, and so far away from a side in the dark, m. */
const MIDDLE = -0.1;
const AWAY = 1.05;
/** So much of it is left when both are in the dark. */
const BOTH = 0.3;
const WARM = '#ffb765';
/** The light of the morning comes so fast, each second, and in this colour. */
const RISES = 0.9;
const MORNING = new Color('#ffe0cd');

/** The room: floor, table and stools, the cloth with its shadows behind the one across, the hanging lamp, and all the light. It is built to be seen from the first seat; for another one all of it is turned. */
export class Room {
  readonly root = new Group();
  /** The cloth and all that belongs to it, behind Dalang. */
  private readonly behind = new Group();
  /** What he sits on when he is not across from the player. */
  private readonly stool = new Group();
  /** What the others sit on: two of them always, and two more at the larger table. */
  private readonly stools = Array.from({ length: 4 }, () => stoolOf());
  private readonly table: Mesh;
  /** Between two friends nothing leans to one of them. */
  private between = false;
  /** The stand of the gun in the middle of the table. */
  readonly stand = new Group();
  /** How many lamps burn before each. */
  lit: readonly number[] = [0, 0];
  /** Their last lamp went out for good: that side has no light any more. */
  dark: readonly boolean[] = [false, false];
  /** The shadows dance for so long, s. */
  dance = 0;
  /** The masks of the night on the cloth, before he wears them. */
  masks: readonly MaskId[] = [];
  /** How far the sun should be up, 0..1, and how far it is. */
  sun = 0;
  dawn = 0;
  /** The mountain leaf stands in the middle of the cloth. */
  hill = true;
  private readonly morning = cloth(MORNING_CLOTH);
  private readonly announced = new Group();
  private readonly spot = new SpotLight('#ffc98a', FULL.spot, 8, 0.86, 0.7, 1.7);
  private readonly sky = new HemisphereLight('#8a90ff', '#331433', FULL.sky);
  private readonly back = new PointLight('#ff9a4a', FULL.back, 6, 1.5);
  /** Of a shot; between rounds the stall has it, so that there is never one light more. */
  readonly flash = new PointLight('#fff0c8', 0, 6, 1.4);
  private readonly seats = [new PointLight(WARM, 0.5, 2.6, 1.7), new PointLight(WARM, 0.5, 2.6, 1.7)] as const;
  private readonly lamp = new Group();
  /** The lamp is a pendulum: how far it hangs to the side and to the front, and how fast that changes. */
  private readonly swing = new Vector2(0.03, 0.02);
  private readonly swinging = new Vector2();
  private readonly cloth = cloth(NIGHT_CLOTH);
  private readonly shadows: { o: Mesh; x: number; y: number }[] = [];
  private t = 0;
  /** It goes dark after a bang, and the shadows hide: from 1 down to 0. */
  private dim = 0;
  private duck = 0;
  /** How much of the hanging lamp there is. */
  private above = 1;

  constructor() {
    const { root, spot, lamp, stand } = this;
    const floor = solid(new CircleGeometry(9, 48), planks(), [0, 0, 0], [-Math.PI / 2, 0, 0]);
    floor.castShadow = false;
    root.add(
      floor,
      this.table = solid(new CylinderGeometry(EDGE, EDGE - 0.03, 0.05, 72), [paint('#0d0607', 0.75), tableTop(), WOOD], [0, TOP - 0.025, 0]),
      solid(new CylinderGeometry(0.1, 0.32, TOP - 0.05, 24), WOOD, [0, (TOP - 0.05) / 2, 0]),
      ...this.stools,
    );
    this.stools.forEach((o, i) => { o.name = `seat ${i}`; });
    stand.add(
      solid(new CylinderGeometry(0.075, 0.09, 0.02, 32), BRASS, [0, 0.01, 0]), solid(new CylinderGeometry(0.012, 0.016, 0.09, 14), BRASS, [0, 0.06, 0]),
      solid(new TorusGeometry(0.03, 0.006, 10, 22, Math.PI), BRASS, [0, 0.128, 0], [0, 0, Math.PI]),
    );
    stand.position.y = TOP;

    // The frame of the cloth, and what moves behind it.
    root.add(stand, this.behind);
    const { behind } = this;
    behind.name = 'behind';
    behind.add(this.cloth, this.morning, this.stool);
    this.stool.name = 'stool';
    this.stool.visible = false;
    this.stool.add(stoolOf());
    this.morning.position.z += 0.008;
    this.morning.material.transparent = true;
    this.morning.name = 'morning';
    this.morning.renderOrder = -1; // before the shadows on it
    this.morning.visible = false;
    for (const x of [-3.8, 3.8]) behind.add(solid(new CylinderGeometry(0.09, 0.11, 3.5, 16), WOOD, [x, 1.75, -2.95]), solid(new SphereGeometry(0.15, 18, 14), BRASS, [x, 3.5, -2.95]));
    behind.add(solid(new BoxGeometry(7.9, 0.2, 0.16), WOOD, [0, 3.22, -2.95]), solid(new BoxGeometry(7.9, 0.24, 0.3), WOOD, [0, 0.1, -2.95]));
    for (const [draw, x, y, h, turned] of [[HILL, 0, 1.6, 1.9, 1], [PUPPET, -2.25, 1.42, 1.75, -1], [PUPPET, 2.25, 1.42, 1.75, 1]] as const) {
      const o = shadow(draw, h * 0.67, h);
      o.name = 'shadow';
      o.material.side = DoubleSide; // one of them is turned round
      o.position.set(x, y, CLOTH.z + 0.03);
      o.scale.x = turned;
      this.shadows.push({ o, x, y });
      behind.add(o);
    }

    const shade = solid(lathe([[0, 0], [0.12, 0.01], [0.2, 0.07], [0.22, 0.12], [0.19, 0.12]], 32), new MeshStandardMaterial({ color: '#d9a441', roughness: 0.3, metalness: 0.8, side: DoubleSide }), [0, -1.32, 0]);
    shade.castShadow = false;
    const light = glow('#ffc36a', 0.75, 0.9);
    light.position.y = -1.13;
    spot.position.y = -1.3;
    spot.castShadow = true;
    spot.shadow.mapSize.set(2048, 2048);
    spot.shadow.bias = -0.0005;
    spot.shadow.radius = 4;
    spot.target.name = 'target';
    spot.target.position.set(0, 0.6, MIDDLE);
    lamp.position.set(0, 3.7, 0.05);
    lamp.add(shade, light, spot);
    for (let i = 0; i < 3; i++) {
      const a = (i / 3) * Math.PI * 2;
      const chain = solid(new CylinderGeometry(0.005, 0.005, 1.25, 6), BRASS, [Math.cos(a) * 0.1, -0.6, Math.sin(a) * 0.1], [Math.sin(a) * 0.16, 0, Math.cos(a) * 0.16]);
      chain.castShadow = false;
      lamp.add(chain);
    }
    this.announced.position.set(0, MASK.y, MASK.z);
    behind.add(this.announced, this.back);
    this.back.position.set(0, 1.9, -2.1);
    this.seats[0].position.set(0.37, TOP + 0.36, 0.3);
    this.seats[1].position.set(-0.3, TOP + 0.36, -0.36);
    root.add(lamp, spot.target, this.sky, this.flash, ...this.seats);
  }

  /** Who sits where; Dalang before the cloth. */
  seat({ players, dalang: him, table }: Seats): void {
    this.behind.rotation.y = angleOf(him) - Math.PI;
    this.stool.visible = this.between = him !== 1;
    this.stool.position.z = -farOf(him) - 0.03;
    this.table.scale.set(table, 1, table);
    this.stools.forEach((o, i) => {
      const w = players[i];
      o.visible = w !== undefined;
      if (w !== undefined) o.position.copy(turned(w, new Vector3(0, 0, farOf(w) + 0.03)));
    });
    const [a, b] = this.seats;
    this.several = players.length > 2 ? players : null;
    a.position.set(0.37, TOP + 0.36, 0.3);
    b.position.set(-0.3, TOP + 0.36, -0.36);
    if (!this.several) return;
    // One light for those at each side of him.
    const half = (of: readonly Who[]): Vector3 => of.reduce((sum, w) => sum.add(turned(w, new Vector3(0, 0, 0.5 / of.length))), new Vector3(0, TOP + 0.4, 0));
    a.position.copy(half(players.slice(0, 1)));
    b.position.copy(half(players.slice(-1)));
  }
  /** Three or four play. */
  private several: readonly Who[] | null = null;

  /** Whoever sits there has pushed their stool to `at`. */
  pushed(w: Who, at: Vector3): void { this.stools[nth(w)]?.position.set(at.x, 0, at.z); }

  /** A live shell, out of a gun whose muzzle is at `muzzle`, into whoever sits at `at`. */
  bang(at: Who, heavy: boolean, muzzle: Vector3, calm: boolean): void {
    this.flash.color.set('#fff0c8');
    this.flash.position.copy(muzzle);
    this.flash.intensity = calm ? 0 : 40;
    this.dim = this.duck = 1;
    if (calm) return;
    const hard = heavy ? 1.4 : 1;
    this.swinging.add((this.several ? new Vector2(Math.sin(angleOf(at)), Math.cos(angleOf(at))).multiplyScalar(2.2) : new Vector2(Math.sin(this.t * 7), at ? -2.2 : 2.2)).multiplyScalar(hard));
  }

  /** Nothing is left of a match before. */
  reset(): void {
    this.dim = this.duck = this.dance = this.flash.intensity = this.sun = this.dawn = 0;
    this.swing.set(0.03, 0.02);
    this.swinging.set(0, 0);
  }

  private announce(dt: number, calm: boolean): void {
    const { announced: a, masks } = this;
    const now = masks.join();
    if (now !== (a.userData.now ?? '')) {
      a.userData.now = now;
      a.clear();
      masks.forEach((id, i) => {
        const o = mask(id);
        o.rotation.y = Math.PI;
        if (masks.length > 1) o.position.x = ((i * 2 - 1) * MASK.apart) / MASK.two;
        o.traverse((x) => { x.castShadow = false; });
        a.add(o);
      });
      a.scale.setScalar(0.01);
    }
    this.shadows[0]!.o.visible = masks.length === 0 && this.hill;
    const size = masks.length > 1 ? MASK.two : MASK.size;
    a.scale.setScalar(a.scale.x + (size - a.scale.x) * (calm ? 1 : 1 - Math.exp(-dt * 5)));
    a.rotation.z = calm ? 0 : Math.sin(this.t * 1.4) * 0.07;
  }

  /** `calm`: the player asked their system for less motion. */
  update(dt: number, calm: boolean): void {
    this.t += dt;
    const { t, swing, swinging } = this;
    for (let left = Math.min(dt, 0.1); left > 1e-6; left -= 1 / 120) {
      const h = Math.min(1 / 120, left);
      swinging.addScaledVector(swing, -11 * h).multiplyScalar(Math.exp(-0.55 * h));
      swing.addScaledVector(swinging, h);
    }
    if (swing.length() < 0.02 && !calm) swinging.add(new Vector2(Math.sin(t * 3.1), Math.cos(t * 2.7)).multiplyScalar(dt * 0.12)); // never quite still
    this.lamp.rotation.set(swing.y * 0.3, 0, swing.x * 0.3);

    this.dim = Math.max(0, this.dim - dt / 1.5);
    this.flash.intensity *= Math.exp(-dt * 16);
    const left = 1 - 0.93 * Math.sin((Math.min(1, this.dim * 1.15) * Math.PI) / 2);
    const [mine, his] = this.several ? [false, false] : this.dark;
    this.above += ((mine && his ? BOTH : 1) - this.above) * (1 - Math.exp(-dt * 2));
    this.dawn = Math.abs(this.sun - this.dawn) < 0.002 ? this.sun : this.dawn + (this.sun - this.dawn) * (1 - Math.exp(-dt * RISES));
    const { dawn } = this;
    this.spot.intensity = FULL.spot * (1 - 0.45 * dawn) * left * this.above * (0.97 + 0.03 * Math.sin(t * 9));
    this.sky.intensity = (FULL.sky + 2.2 * dawn) * (0.25 + 0.75 * left);
    this.sky.color.set('#8a90ff').lerp(MORNING, dawn);
    this.morning.visible = dawn > 0;
    this.morning.material.opacity = this.morning.material.map ? dawn : 0;
    this.morning.material.color.setScalar(0.15 + 0.85 * left);
    this.back.intensity = FULL.back * left;
    this.cloth.material.color = this.cloth.material.map ? new Color().setScalar(FULL.cloth * (0.15 + 0.85 * left)) : new Color('#a8481f');
    this.seats.forEach((s, side) => {
      const i = this.several && side ? this.several.length - 1 : side;
      s.intensity += ((this.dark[i] ? 0 : this.lit[i]! * 0.1 + 0.05) - s.intensity) * (1 - Math.exp(-dt * 6));
    });
    const { position } = this.spot.target;
    position.z += ((this.between ? 0 : MIDDLE) + (his ? AWAY : 0) - (mine ? AWAY : 0) - position.z) * (1 - Math.exp(-dt * 2));

    this.announce(dt, calm);
    this.duck = Math.max(0, this.duck - dt / 1.6);
    this.dance = Math.max(0, this.dance - dt);
    this.shadows.forEach(({ o, x, y }, i) => {
      const hop = this.dance > 0 && !calm ? Math.sin(t * 9 + i * 2) : 0;
      const slow = calm ? 0 : 1;
      o.position.x = x + Math.sin(t * 0.35 + i * 2) * 0.1 * slow + hop * 0.1;
      o.position.y = y - Math.sin((Math.min(1, this.duck * 1.4) * Math.PI) / 2) * 0.75 * slow + Math.abs(hop) * 0.16;
      o.rotation.z = Math.sin(t * 0.6 + i * 1.7) * 0.05 * slow + hop * 0.16;
    });
  }
}
