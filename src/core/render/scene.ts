import {
  Color,
  DirectionalLight,
  HemisphereLight,
  PCFShadowMap,
  PerspectiveCamera,
  Scene,
  Vector3,
  WebGLRenderer,
} from 'three';
import type { MatchView } from '../../games/tennis/match.ts';
import type { Vec3 } from '../vec.ts';
import { BallMesh } from '../../games/tennis/render/ball.ts';
import { buildCourt } from '../../games/tennis/render/court.ts';
import { PlayerMesh } from './player.ts';

const CAMERAS = {
  solo: { pos: new Vector3(0, 4.2, 18.5), look: new Vector3(0, 0, -4), fov: 50 },
  broadcast: { pos: new Vector3(0, 22, 16), look: new Vector3(0, 0, -1), fov: 62 },
} as const;

export class GameRenderer {
  private readonly renderer: WebGLRenderer;
  private readonly scene = new Scene();
  private readonly camera = new PerspectiveCamera(50, 16 / 9, 0.1, 200);
  private readonly players: PlayerMesh[] = [];
  private readonly ball = new BallMesh();
  private readonly scratch = new Vector3();

  constructor(private readonly canvas: HTMLCanvasElement) {
    this.renderer = new WebGLRenderer({ canvas, antialias: true });
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = PCFShadowMap;
    this.scene.background = new Color('#17202b');

    this.scene.add(new HemisphereLight('#dfeaff', '#7a5a48', 1.6));
    const sun = new DirectionalLight('#ffffff', 2.2);
    sun.position.set(6, 16, 8);
    sun.castShadow = true;
    sun.shadow.mapSize.set(2048, 2048);
    const sc = sun.shadow.camera;
    sc.left = -16;
    sc.right = 16;
    sc.top = 16;
    sc.bottom = -16;
    sc.near = 1;
    sc.far = 50;
    this.scene.add(sun);

    this.scene.add(buildCourt(), this.ball.group);
    for (let slot = 0; slot < 4; slot++) {
      const p = new PlayerMesh(slot < 2 ? 0 : 1);
      p.group.visible = false;
      this.players.push(p);
      this.scene.add(p.group);
    }
    this.setCamera('solo');
    this.resize();
  }

  setCamera(kind: 'solo' | 'broadcast'): void {
    const c = CAMERAS[kind];
    this.camera.position.copy(c.pos);
    this.camera.fov = c.fov;
    this.camera.updateProjectionMatrix();
    this.camera.lookAt(c.look);
    this.camera.updateMatrixWorld();
  }

  render(view: MatchView, dt: number): void {
    const shown = new Set<number>();
    for (const p of view.players) {
      const m = this.players[p.slot];
      if (!m) continue;
      shown.add(p.slot);
      m.group.visible = true;
      m.update(p, dt);
    }
    this.players.forEach((m, slot) => {
      if (shown.has(slot)) return;
      m.group.visible = false;
      m.reset();
    });
    this.ball.update(view.ballVisible && view.ball ? view.ball.pos : null, dt);
    this.renderer.render(this.scene, this.camera);
  }

  powerServe(): void {
    this.ball.powerServe();
  }

  showBounce(pos: Vec3): void {
    this.ball.showBounce(pos);
  }

  worldToScreen(p: Vec3): { x: number; y: number } {
    this.camera.updateMatrixWorld();
    const v = this.scratch.set(p.x, p.y, p.z).project(this.camera);
    return {
      x: (v.x * 0.5 + 0.5) * this.canvas.clientWidth,
      y: (-v.y * 0.5 + 0.5) * this.canvas.clientHeight,
    };
  }

  resize(): void {
    const w = this.canvas.clientWidth || 1280;
    const h = this.canvas.clientHeight || 720;
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    this.renderer.setSize(w, h, false);
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
  }
}
