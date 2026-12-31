import { BoxGeometry, CylinderGeometry, DoubleSide, Group, Mesh, MeshBasicMaterial, MeshStandardMaterial, SphereGeometry, TorusGeometry } from 'three';
import { boxMesh, canvasTexture, matte, surface } from '../render/kit.ts';
import { HOOP, type Heard } from './ball.ts';

/** `glow`: it gives light of its own. */
export const ballSkin = (a: string, line: string, glow = 0): MeshStandardMaterial => { const m = surface(canvasTexture(256, 128, (g) => { g.fillStyle = a; g.fillRect(0, 0, 256, 128); g.strokeStyle = line; g.lineWidth = 6; g.beginPath(); g.moveTo(0, 64); g.lineTo(256, 64); for (const x of [0, 64, 128, 192, 256]) { g.moveTo(x, 0); g.lineTo(x, 128); } g.stroke(); }), a, 0.5); if (glow) { m.emissive.set(a); m.emissiveIntensity = glow; } return m; };
export const BALL = new SphereGeometry(HOOP.ball, 28, 18);

/** The post, the board, the ring, and a net that swings when a ball goes through it. */
export class Hoop {
  readonly group = new Group();
  private readonly net: Mesh;
  private readonly rim: Mesh;
  private kick = 0;
  private sway = 0;
  private rattle = 0;

  constructor() {
    const g = this.group, steel = matte('#26364f', 0.4), white = matte('#eef2f6', 0.4), face = canvasTexture(512, 320, (c) => { c.fillStyle = '#ffffff'; c.fillRect(0, 0, 512, 320); c.strokeStyle = '#ff6a2b'; c.lineWidth = 18; c.strokeRect(9, 9, 494, 302); c.strokeRect(166, 130, 180, 130); }), board = new Mesh(new BoxGeometry(1.8, 1.12, 0.06), [white, white, white, white, surface(face, '#ffffff', 0.3), white]); board.position.set(0, 3.42, HOOP.board - 0.03); board.castShadow = true;
    g.add(boxMesh(0.2, 3.3, 0.2, steel, 0, 1.65, -1.65, true), boxMesh(0.14, 0.14, 1.2, steel, 0, 3.2, -1.05, true), boxMesh(0.62, 1.5, 0.62, matte('#ffd21f', 0.7), 0, 0.75, -1.65, true), board); this.rim = new Mesh(new TorusGeometry(HOOP.rim, 0.022, 12, 48).rotateX(Math.PI / 2), matte('#ff5a1f', 0.3)); this.rim.position.y = HOOP.high; this.rim.castShadow = true;
    const web = canvasTexture(256, 128, (c) => { c.strokeStyle = '#fff'; c.lineWidth = 5; for (let i = -4; i < 14; i++) { c.beginPath(); c.moveTo(i * 32, 0); c.lineTo(i * 32 + 64, 128); c.moveTo(i * 32 + 64, 0); c.lineTo(i * 32, 128); c.stroke(); } }); this.net = new Mesh(new CylinderGeometry(HOOP.rim, HOOP.rim * 0.6, 0.46, 24, 6, true).translate(0, -0.23, 0), new MeshBasicMaterial({ ...(web ? { map: web } : { color: '#ffffff' }), transparent: true, side: DoubleSide, depthWrite: false })); this.net.position.y = HOOP.high; g.add(this.rim, this.net, boxMesh(0.16, 0.05, 0.16, steel, 0, HOOP.high, HOOP.board + 0.07));
  }

  /** What a ball did to it. */
  felt(what: Heard, k = 1, x = 0): void {
    if (what === 'in') { this.kick = k; this.sway = Math.min(0.3, Math.max(-0.3, x * 0.2)); } else if (what !== 'bounce') this.rattle = Math.max(this.rattle, k);
  }
  update(dt: number, t: number): void { this.kick *= Math.exp(-4.2 * dt); this.sway *= Math.exp(-2.4 * dt); this.rattle *= Math.exp(-9 * dt); const k = this.kick; this.net.scale.set(1 + k * 0.16 * Math.sin(t * 26), 1 - k * 0.3 * Math.sin(t * 19 + 1), 1 + k * 0.16 * Math.sin(t * 26)); this.net.rotation.z = this.sway * Math.sin(t * 9); this.rim.rotation.x = this.net.rotation.x = this.rattle * 0.05 * Math.sin(t * 60); }
}
