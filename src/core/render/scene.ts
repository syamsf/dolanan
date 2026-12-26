import { Color, Fog, NeutralToneMapping, PCFShadowMap, PerspectiveCamera, Scene, Vector3, WebGLRenderer } from 'three';
import type { Aids } from '../aids.ts';
import { easePose, focusOn, FULL_VIEW, HALF_ASPECT, turnPose, widen, type View } from '../follow.ts';
import type { CameraPose, CourtScene, GameEvent, GameScene, GameView, OwnScene, Sky, SoundCue } from '../game.ts';
import { reducedMotion } from '../motion.ts';
import { Shake } from '../shake.ts';
import type { Vec3 } from '../vec.ts';
import { AidsMesh } from './aids.ts';
import { disposeTree } from './dispose.ts';
import { Effects } from './effects.ts';
import { Pace, sharpness } from './pace.ts';
import { CourtPlayer } from './person/courtPlayer.ts';
import { moodAfter, nextHit } from './player.ts';
import { SkyLights } from './skyLight.ts';

const SLOTS = 4;
/** A part of the canvas, in page px from its top left, and what is seen in it. */
interface Pane {
  view: View;
  camera: PerspectiveCamera;
  aids: AidsMesh;
  x: number;
  w: number;
  h: number;
  /** Where the camera is, as if the court were turned to its side; null after a cut, so the next frame starts right at its target. */
  pose: CameraPose | null;
}

const isOwn = (s: GameScene): s is OwnScene => 'camera' in s;

/** The game-neutral shell: renderer, cameras, player figures. One match may be seen from several sides at once, next to each other. The game supplies the world through its GameScene, and some also the figures and the camera. */
export class GameRenderer {
  private readonly renderer: WebGLRenderer;
  private readonly scene = new Scene();
  private panes: Pane[] = [];
  private views = FULL_VIEW;
  private players: CourtPlayer[] = [];
  private game: GameScene | null = null;
  private sky: Sky | null = null;
  private readonly skyLights: SkyLights;
  private readonly effects = new Effects();
  private readonly shake = new Shake();
  /** Who won the point just played, until the next serve is due. */
  private winner: 0 | 1 | null = null;
  private readonly scratch = new Vector3();
  private readonly pace = new Pace();
  private drawnAt = 0;

  constructor(private readonly canvas: HTMLCanvasElement) {
    this.renderer = new WebGLRenderer({ canvas, antialias: true });
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = PCFShadowMap;
    this.renderer.toneMapping = NeutralToneMapping;
    this.skyLights = new SkyLights(this.renderer);
    canvas.addEventListener('webglcontextrestored', () => { if (this.game) this.lightUp(this.game); }); // the graphics card forgot it
    this.scene.add(this.effects.group);
    this.setViews(FULL_VIEW);
  }

  /** On a weaker computer with a fine screen the picture gets fewer pixels, until the next sport is picked: nothing else has been found to help much. */
  private keepPace(): void {
    const now = performance.now();
    const ms = now - this.drawnAt;
    this.drawnAt = now;
    if (this.pace.next(ms, this.sharp(1) < this.sharp())) this.resize();
  }

  private size(): [w: number, h: number] { return [this.canvas.clientWidth || 1280, this.canvas.clientHeight || 720]; }

  /** The canvas's pixels to one of the page's, now or after `more` steps. */
  private sharp(more = 0): number {
    const [w, h] = this.size();
    return sharpness(window.devicePixelRatio, this.pace.steps + more, w * h);
  }

  /** Swap in a game's scene: replaces the world and rebuilds the figures with its racket. Keeps the views. */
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
    this.scene.environmentRotation.y = 0;
    this.pace.begin();
    this.scene.add(scene.root);
    this.lightUp(scene);
    this.players = [];
    if (!isOwn(scene)) {
      this.effects.setTrail(scene.trail);
      for (let slot = 0; slot < SLOTS; slot++) {
        const p = new CourtPlayer(slot, scene.racket(), scene.style);
        p.group.visible = false;
        this.players.push(p);
        this.scene.add(p.group);
      }
    }
    this.setViews(this.views);
  }

  /** The light of all its skies is made now, and not in the middle of a match. */
  private lightUp(scene: GameScene): void {
    const skies = (isOwn(scene) && scene.skies) || [scene.sky];
    this.skyLights.make(skies.flatMap(({ light }) => light ?? []));
    this.sky = null;
    this.paintSky(scene.sky);
  }

  private paintSky(sky: Sky): void {
    if (sky === this.sky) return;
    this.sky = sky;
    this.scene.environment = this.skyLights.of(sky.light);
    this.scene.environmentIntensity = sky.light?.strong ?? 1;
    this.scene.background = new Color(sky.background);
    this.scene.fog = new Fog(sky.background, sky.fogNear, sky.fogFar);
  }

  /** The current scene's sound for an event, if it has one. */
  sound(e: GameEvent): SoundCue | null {
    return this.game?.sound(e) ?? null;
  }

  /** `shake`: whether a hard hit may move the camera. */
  onEvent(e: GameEvent, shake = true): void {
    this.game?.onEvent(e);
    this.effects.onEvent(e);
    if (e.type === 'hit') this.players[e.slot]?.hit(e.pos, e.kind);
    if (e.type === 'point' || e.type === 'match') this.winner = e.team;
    if (shake && e.type === 'hit' && e.hard && !reducedMotion()) this.shake.hit();
  }

  /** Cut to these pictures of the match, from left to right. A scene with its own camera gets the whole canvas, unless it has one for each side. */
  setViews(views: readonly View[]): void {
    this.views = views;
    const shown = this.game && isOwn(this.game) && !this.game.sides ? FULL_VIEW : views;
    for (const p of this.panes) {
      this.scene.remove(p.aids.group);
      disposeTree(p.aids.group);
    }
    this.panes = shown.map((view) => ({ view, camera: new PerspectiveCamera(50, 16 / 9, 0.1, 200), aids: new AidsMesh(), x: 0, w: 1, h: 1, pose: null }));
    for (const p of this.panes) this.scene.add(p.aids.group);
    this.resize();
    this.effects.clear();
    this.shake.stop();
    this.winner = null; // a cut is to another match
    for (const p of this.players) p.reset();
    this.game?.cut();
  }

  /** Where the camera of `p` should be, as if the court were turned to its side. */
  private target({ view: { side, camera } }: Pane, { cameras }: CourtScene, view: GameView): CameraPose {
    if (camera === 'broadcast') return cameras.broadcast;
    const at = focusOn(view, side);
    if (camera === 'solo') return cameras.solo(at);
    return view.players.filter((p) => p.team === side).length > 1 ? cameras.half.two(at) : cameras.half.one(at);
  }

  /** `shake`: how far off its place the camera is. It never moves the camera for good. */
  private aim(p: Pane, c: CameraPose, shake: { x: number; y: number }): void {
    const { camera } = p;
    camera.position.set(c.pos.x, c.pos.y, c.pos.z);
    camera.fov = p.view.camera === 'half' ? widen(c.fov, camera.aspect, HALF_ASPECT) : c.fov;
    camera.updateProjectionMatrix();
    camera.lookAt(c.look.x, c.look.y, c.look.z);
    camera.position.x += shake.x;
    camera.position.y += shake.y;
    camera.updateMatrixWorld();
  }

  private draw(p: Pane): void {
    for (const q of this.panes) q.aids.group.visible = q === p;
    this.renderer.setViewport(p.x, 0, p.w, p.h);
    this.renderer.setScissor(p.x, 0, p.w, p.h);
    this.renderer.render(this.scene, p.camera);
  }

  /** Draw a frame. `aids`: what to show the human players in each view, null or nothing for none. */
  render(view: GameView, dt: number, aids: readonly (Aids | null)[]): void {
    const game = this.game;
    const shake = this.shake.step(dt);
    if (game) this.keepPace();
    if (game && isOwn(game)) {
      game.update(view.scene, dt);
      this.paintSky(game.sky);
      this.scene.environmentIntensity = (game.sky.light?.strong ?? 1) * (game.skyLeft ?? 1);
      this.effects.update(null, dt);
      for (const p of this.panes) {
        this.aim(p, game.camera(view.scene, dt, p.view), shake);
        p.aids.update(null, [], p.camera, dt);
        this.draw(p);
      }
      return;
    }
    const serve = game?.serve ?? 'hand';
    const held = game?.held(view.scene) ?? null;
    if (view.atServeBoundary) this.winner = null;
    const shown = new Set<number>();
    let inHand = true;
    for (const p of view.players) {
      const m = this.players[p.slot];
      if (!m) continue;
      shown.add(p.slot);
      m.group.visible = true;
      m.setMood(moodAfter(p.slot, this.winner));
      m.update(p, nextHit(view, p.slot, serve), dt, {
        ball: view.ball, held: p.slot === view.serveWaitSlot ? held : null, pause: view.serveWaitSlot !== null,
      });
      if (held && p.slot === view.serveWaitSlot) inHand = m.caught;
    }
    this.players.forEach((m, slot) => {
      if (shown.has(slot)) return;
      m.group.visible = false;
      m.reset();
    });
    for (const [a, b] of [[0, 1], [2, 3]] as const) if (shown.has(a) && shown.has(b)) CourtPlayer.meet(this.players[a]!, this.players[b]!);
    game?.update(view.scene, dt, inHand);
    if (game?.ball === null) this.effects.noTrail();
    this.effects.update(game?.ball === undefined ? view.ball : game.ball, dt);
    this.panes.forEach((p, i) => {
      if (game) {
        const target = this.target(p, game, view);
        p.pose = p.pose ? easePose(p.pose, target, dt) : target;
        this.aim(p, turnPose(p.pose, p.view.side), shake);
        game.surroundings.rotation.y = this.scene.environmentRotation.y = p.view.side === 0 ? 0 : Math.PI; // and the light with them
      }
      p.aids.update(aids[i] ?? null, view.players, p.camera, dt);
      this.effects.face(p.camera.position);
      this.draw(p);
    });
  }

  /** Where `p` is on the page, px, in one of the views. */
  worldToScreen(p: Vec3, view = 0): { x: number; y: number } {
    const pane = this.panes[view] ?? this.panes[0]!;
    const v = this.scratch.set(p.x, p.y, p.z).project(pane.camera);
    return { x: pane.x + (v.x * 0.5 + 0.5) * pane.w, y: (-v.y * 0.5 + 0.5) * pane.h };
  }

  /** Where `p` is on the page in each view that has it: not behind its camera, nor off to the side, where the other half is. */
  shownAt(p: Vec3): { x: number; y: number }[] {
    return this.panes.flatMap(({ camera }, i) => {
      const { x, z } = this.scratch.set(p.x, p.y, p.z).project(camera);
      return Math.abs(x) <= 1 && z < 1 ? [this.worldToScreen(p, i)] : [];
    });
  }

  /** The part of the page a view has, from left to right, px. */
  room(view: number): { left: number; right: number } {
    const { x, w } = this.panes[view] ?? this.panes[0]!;
    return { left: x, right: x + w };
  }

  resize(): void {
    const [w, h] = this.size();
    this.renderer.setPixelRatio(this.sharp());
    this.renderer.setSize(w, h, false);
    const n = this.panes.length;
    this.renderer.setScissorTest(n > 1);
    this.panes.forEach((p, i) => {
      p.x = Math.round((w * i) / n);
      p.w = Math.round((w * (i + 1)) / n) - p.x;
      p.h = h;
      p.camera.aspect = p.w / h;
      p.camera.updateProjectionMatrix();
    });
  }
}
