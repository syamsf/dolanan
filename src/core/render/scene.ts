import { Color, PCFShadowMap, PerspectiveCamera, Scene, Texture, Vector3, WebGLRenderer, type Material, type Mesh, type Object3D, type Light, type LightShadow } from 'three';
import type { Aids } from '../aids.ts';
import { easePose, soloFocus } from '../follow.ts';
import type { CameraPose, GameEvent, GameScene, GameView, SoundCue } from '../game.ts';
import type { Vec3 } from '../vec.ts';
import { AidsMesh } from './aids.ts';
import { PlayerMesh } from './player.ts';

const SLOTS = 4;

/** Frees the GPU resources of everything under `root`; a swapped-out scene is never drawn again. */
function disposeTree(root: Object3D): void {
  root.traverse((o) => {
    const m = o as Mesh;
    (o as Light & { shadow?: LightShadow }).shadow?.dispose();
    m.geometry?.dispose();
    const mats: Material[] = Array.isArray(m.material) ? m.material : m.material ? [m.material] : [];
    for (const mat of mats) {
      for (const v of Object.values(mat)) if (v instanceof Texture) v.dispose();
      mat.dispose();
    }
  });
}

/** The game-neutral shell: renderer, camera, player figures. The game supplies the world through its GameScene. */
export class GameRenderer {
  private readonly renderer: WebGLRenderer;
  private readonly scene = new Scene();
  private readonly camera = new PerspectiveCamera(50, 16 / 9, 0.1, 200);
  private players: PlayerMesh[] = [];
  private game: GameScene | null = null;
  private readonly aids = new AidsMesh();
  private kind: 'solo' | 'broadcast' = 'solo';
  /** Where the camera is; null after a cut, so the next frame starts right at its target. */
  private pose: CameraPose | null = null;
  private readonly scratch = new Vector3();

  constructor(private readonly canvas: HTMLCanvasElement) {
    this.renderer = new WebGLRenderer({ canvas, antialias: true });
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = PCFShadowMap;
    this.scene.background = new Color('#17202b');
    this.scene.add(this.aids.group);
    this.resize();
  }

  /** Swap in a game's scene: replaces the world and rebuilds the figures with its racket. Keeps the camera kind. */
  setGame(scene: GameScene): void {
    if (this.game) {
      this.scene.remove(this.game.root);
      disposeTree(this.game.root);
    }
    for (const p of this.players) {
      this.scene.remove(p.group);
      disposeTree(p.group);
    }
    this.game = scene;
    this.scene.add(scene.root);
    this.players = [];
    for (let slot = 0; slot < SLOTS; slot++) {
      const p = new PlayerMesh(slot < 2 ? 0 : 1, scene.racket());
      p.group.visible = false;
      this.players.push(p);
      this.scene.add(p.group);
    }
    this.setCamera(this.kind);
  }

  /** The current scene's sound for an event, if it has one. */
  sound(e: GameEvent): SoundCue | null {
    return this.game?.sound(e) ?? null;
  }

  onEvent(e: GameEvent): void {
    this.game?.onEvent(e);
  }

  /** Cut to a camera. `solo` then follows the player in slot 0. */
  setCamera(kind: 'solo' | 'broadcast'): void {
    this.kind = kind;
    this.pose = null;
  }

  private moveCamera(view: GameView, dt: number): void {
    if (!this.game) return;
    const { solo, broadcast } = this.game.cameras;
    const target = this.kind === 'solo' ? solo(soloFocus(view)) : broadcast;
    const c = this.pose ? easePose(this.pose, target, dt) : target;
    this.pose = c;
    this.camera.position.set(c.pos.x, c.pos.y, c.pos.z);
    this.camera.fov = c.fov;
    this.camera.updateProjectionMatrix();
    this.camera.lookAt(c.look.x, c.look.y, c.look.z);
    this.camera.updateMatrixWorld();
  }

  /** Draw a frame. `aids`: what to show the human players, null for none. */
  render(view: GameView, dt: number, aids: Aids | null): void {
    this.moveCamera(view, dt);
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
    this.game?.update(view.scene, dt);
    this.aids.update(aids, view.players, this.camera, dt);
    this.renderer.render(this.scene, this.camera);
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
