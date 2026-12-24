import { Color, Fog, NeutralToneMapping, PCFShadowMap, PerspectiveCamera, Scene, Vector3, WebGLRenderer } from 'three';
import type { Aids } from '../aids.ts';
import { easePose, soloFocus } from '../follow.ts';
import type { CameraPose, CourtScene, GameEvent, GameScene, GameView, OwnScene, SoundCue } from '../game.ts';
import { reducedMotion } from '../motion.ts';
import { Shake } from '../shake.ts';
import type { Vec3 } from '../vec.ts';
import { AidsMesh } from './aids.ts';
import { disposeTree } from './dispose.ts';
import { Effects } from './effects.ts';
import { PlayerMesh, moodAfter, nextHit } from './player.ts';

const SLOTS = 4;
const isOwn = (s: GameScene): s is OwnScene => 'camera' in s;

/** The game-neutral shell: renderer, camera, player figures. The game supplies the world through its GameScene, and some also the figures and the camera. */
export class GameRenderer {
  private readonly renderer: WebGLRenderer;
  private readonly scene = new Scene();
  private readonly camera = new PerspectiveCamera(50, 16 / 9, 0.1, 200);
  private players: PlayerMesh[] = [];
  private game: GameScene | null = null;
  private readonly aids = new AidsMesh();
  private readonly effects = new Effects();
  private readonly shake = new Shake();
  private kind: 'solo' | 'broadcast' = 'solo';
  /** Who won the point just played, until the next serve is due. */
  private winner: 0 | 1 | null = null;
  /** Where the camera is; null after a cut, so the next frame starts right at its target. */
  private pose: CameraPose | null = null;
  private readonly scratch = new Vector3();

  constructor(private readonly canvas: HTMLCanvasElement) {
    this.renderer = new WebGLRenderer({ canvas, antialias: true });
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = PCFShadowMap;
    this.renderer.toneMapping = NeutralToneMapping;
    this.scene.add(this.aids.group, this.effects.group);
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
    this.scene.background = new Color(scene.sky.background);
    this.scene.fog = new Fog(scene.sky.background, scene.sky.fogNear, scene.sky.fogFar);
    this.players = [];
    if (!isOwn(scene)) {
      this.effects.setTrail(scene.trail);
      for (let slot = 0; slot < SLOTS; slot++) {
        const p = new PlayerMesh(slot, scene.racket());
        p.group.visible = false;
        this.players.push(p);
        this.scene.add(p.group);
      }
    }
    this.setCamera(this.kind);
  }

  /** The current scene's sound for an event, if it has one. */
  sound(e: GameEvent): SoundCue | null {
    return this.game?.sound(e) ?? null;
  }

  /** `shake`: whether a hard hit may move the camera. */
  onEvent(e: GameEvent, shake = true): void {
    this.game?.onEvent(e);
    this.effects.onEvent(e);
    if (e.type === 'hit') this.players[e.slot]?.hit(e.pos);
    if (e.type === 'point' || e.type === 'match') this.winner = e.team;
    if (shake && e.type === 'hit' && e.hard && !reducedMotion()) this.shake.hit();
  }

  /** Cut to a camera. `solo` then follows the player in slot 0. */
  setCamera(kind: 'solo' | 'broadcast'): void {
    this.kind = kind;
    this.pose = null;
    this.effects.clear();
    this.shake.stop();
    this.winner = null; // a cut is to another match
    for (const p of this.players) p.reset();
    if (this.game && isOwn(this.game)) this.game.cut();
  }

  private moveCamera(game: CourtScene, view: GameView, dt: number): void {
    const { solo, broadcast } = game.cameras;
    const target = this.kind === 'solo' ? solo(soloFocus(view)) : broadcast;
    this.pose = this.pose ? easePose(this.pose, target, dt) : target;
    this.aim(this.pose, dt);
  }

  private aim(c: CameraPose, dt: number): void {
    this.camera.position.set(c.pos.x, c.pos.y, c.pos.z);
    this.camera.fov = c.fov;
    this.camera.updateProjectionMatrix();
    this.camera.lookAt(c.look.x, c.look.y, c.look.z);
    // On top of the pose, which stays where it was: a shake never moves the camera for good.
    const shake = this.shake.step(dt);
    this.camera.position.x += shake.x;
    this.camera.position.y += shake.y;
    this.camera.updateMatrixWorld();
  }

  /** Draw a frame. `aids`: what to show the human players, null for none. */
  render(view: GameView, dt: number, aids: Aids | null): void {
    const game = this.game;
    if (game && isOwn(game)) {
      game.update(view.scene, dt);
      this.aim(game.camera(view.scene, dt), dt);
      this.aids.update(null, [], this.camera, dt);
      this.effects.update(null, this.camera.position, dt);
      this.renderer.render(this.scene, this.camera);
      return;
    }
    const serve = game?.serve ?? 'hand';
    const held = game?.held(view.scene) ?? null;
    if (game) this.moveCamera(game, view, dt);
    if (view.atServeBoundary) this.winner = null;
    const shown = new Set<number>();
    for (const p of view.players) {
      const m = this.players[p.slot];
      if (!m) continue;
      shown.add(p.slot);
      m.group.visible = true;
      m.setMood(moodAfter(p.slot, this.winner));
      m.update(p, nextHit(view, p.slot, serve), dt, { ball: view.ball, held: p.slot === view.serveWaitSlot ? held : null });
    }
    this.players.forEach((m, slot) => {
      if (shown.has(slot)) return;
      m.group.visible = false;
      m.reset();
    });
    game?.update(view.scene, dt);
    this.effects.update(view.ball, this.camera.position, dt);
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
