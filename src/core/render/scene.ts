import { ACESFilmicToneMapping, Color, Fog, Light, NeutralToneMapping, PCFShadowMap, PerspectiveCamera, Scene, Vector3, WebGLRenderer, type LightShadow, type Object3D } from 'three';
import type { Aids } from '../aids.ts';
import { easePose, focusOn, FULL_VIEW, HALF_ASPECT, sideOf, turnPose, widen, type Side, type View } from '../follow.ts';
import type { CameraPose, CorePlayerView, CourtScene, GameEvent, GameScene, GameView, OwnScene, Sky, SoundCue } from '../game.ts';
import { drawer, withoutCard } from '../graphics.ts';
import { reducedMotion } from '../motion.ts';
import { REPLAY, type ReplayView } from '../replay.ts';
import { Shake } from '../shake.ts';
import type { Vec3 } from '../vec.ts';
import { lowAt, lowPose, type Low } from './again.ts';
import { AidsMesh } from './aids.ts';
import { disposeTree } from './dispose.ts';
import { Effects } from './effects.ts';
import { bare, Pace, sharpness, simpler } from './pace.ts';
import { CourtPlayer } from './person/courtPlayer.ts';
import { moodAfter, nextHit } from './player.ts';
import { SkyLights } from './skyLight.ts';
import { Tape, type Reel } from './tape.ts';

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

/** The point that is shown once more: until when it has been shown, by the match's clock, and where from. */
interface Again { reel: Reel; clock: number; low: Low }
/** Before a replay is seen the figures play this much of it, s, in steps like this, so that they are already running. */
const RUN_IN = { sec: 0.9, step: 1 / 60 } as const;
const NOTHING: readonly GameEvent[] = [];

/** How close to the camera things may be, m. */
const NEAR = 0.1;
const SILENCE: readonly SoundCue[] = [];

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
  private readonly tape = new Tape();
  /** `none`: a replay is due, but this screen has not seen enough of the point. */
  private again: Again | 'none' | null = null;
  /** The one picture of a replay. */
  private readonly whole: Pane = { view: FULL_VIEW[0]!, camera: new PerspectiveCamera(40, 16 / 9, NEAR, 200), aids: new AidsMesh(), x: 0, w: 1, h: 1, pose: null };
  private readonly scratch = new Vector3();
  private readonly pace = new Pace();
  private drawnAt = 0;
  /** How many pixels the screen has for it. */
  private had = 0;
  /** The shadows are left out. */
  private flat = false;
  /** The processor draws, and not a graphics card. */
  readonly withoutCard: boolean;
  private near: number = NEAR;

  constructor(private readonly canvas: HTMLCanvasElement) {
    this.renderer = new WebGLRenderer({ canvas, antialias: true });
    this.withoutCard = withoutCard(drawer(this.renderer.getContext()));
    this.renderer.shadowMap.enabled = true;
    this.renderer.localClippingEnabled = true; // only for whoever asks for it: Athlete.cut
    this.renderer.shadowMap.type = PCFShadowMap;
    this.develop(null);
    this.skyLights = new SkyLights(this.renderer);
    canvas.addEventListener('webglcontextrestored', () => { if (this.game) this.lightUp(this.game); }); // the graphics card forgot it
    this.scene.add(this.effects.group);
    this.setViews(FULL_VIEW);
  }

  /** On a weaker computer the picture gets fewer pixels and at last no shadows, until the next sport is picked: nothing else has been found to help much. */
  private keepPace(): void {
    const now = performance.now();
    const ms = now - this.drawnAt;
    this.drawnAt = now;
    if (this.pace.next(ms, !this.given(bare))) this.resize();
  }

  private size(): [w: number, h: number] { return [this.canvas.clientWidth || 1280, this.canvas.clientHeight || 720]; }

  /** The canvas's pixels to one of the page's, now or after `more` steps. */
  private sharp(more = 0): number {
    const [w, h] = this.size();
    return sharpness(window.devicePixelRatio, this.pace.steps + more, w * h);
  }

  private given(what: typeof bare): boolean {
    const [w, h] = this.size();
    return what(window.devicePixelRatio, this.pace.steps, w * h);
  }

  /** The picture is simpler than it would be on a quicker computer: so that it may be seen, and it helps. */
  get simpler(): boolean { return this.pace.helped && this.given(simpler); }

  /** With or without shadows. They are only drawn no more, and have no strength: a light that casts none would have every material made anew, in the middle of a match. */
  private shade(): void {
    const flat = this.given(bare);
    if (flat === this.flat) return;
    this.flat = flat;
    this.scene.traverse((o) => {
      const { shadow } = o as { shadow?: LightShadow };
      if (!(o instanceof Light) || !o.castShadow || !shadow) return;
      shadow.autoUpdate = !flat;
      shadow.intensity = flat ? 0 : 1;
    });
  }

  /** How the pictures of that scene are taken. */
  private develop(scene: GameScene | null): void {
    const film = scene && isOwn(scene) ? scene.film : undefined;
    this.renderer.toneMapping = film ? ACESFilmicToneMapping : NeutralToneMapping;
    this.renderer.toneMappingExposure = film?.exposure ?? 1;
    this.near = film?.near ?? NEAR;
    this.whole.camera.near = this.near;
    this.whole.camera.updateProjectionMatrix();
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
    this.flat = false; // its lights are new
    this.develop(scene);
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
    this.warmUp();
    this.setViews(this.views);
  }

  /** Everything is drawn once, into one pixel, also what is hidden: the first smash must not have to wait until its ring, streak and feathers are ready. */
  private warmUp(): void {
    const { renderer, scene } = this;
    const { camera } = this.whole;
    const changed: { o: Object3D; visible: boolean; frustumCulled: boolean }[] = [];
    scene.traverse((o) => {
      if (o instanceof Light) return; // another light would be another look for all of them
      changed.push({ o, visible: o.visible, frustumCulled: o.frustumCulled });
      o.visible = true;
      o.frustumCulled = false;
    });
    renderer.compile(scene, camera);
    renderer.setScissorTest(true); // resize() sets it right again
    renderer.setScissor(0, 0, 1, 1);
    renderer.setViewport(0, 0, 1, 1);
    renderer.render(scene, camera);
    for (const { o, visible, frustumCulled } of changed) Object.assign(o, { visible, frustumCulled });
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

  /** Whether the core has to make the sound of a hit. */
  get ownHits(): boolean { return !!this.game && isOwn(this.game) && !!this.game.ownHits; }

  /** What the scene has heard since it was asked last that no event tells of. */
  noises(): readonly SoundCue[] { return (this.game && isOwn(this.game) && this.game.noises?.()) || SILENCE; }

  /** `shake`: whether a hard hit may move the camera. */
  onEvent(e: GameEvent, shake = true): void {
    this.tape.hear(e);
    this.show(e, shake);
    if (e.type === 'point' || e.type === 'match') this.winner = e.team;
  }

  private show(e: GameEvent, shake: boolean): void {
    this.game?.onEvent(e);
    this.effects.onEvent(e);
    if (e.type === 'hit') this.players[e.slot]?.hit(e.pos, e.kind);
    if (shake && e.type === 'hit' && e.hard && !reducedMotion()) this.shake.hit();
  }

  /** It shows the end of a point once more. */
  get replaying(): boolean { return this.again !== null && this.again !== 'none'; }

  /** Cut to these pictures of the match, from left to right. A scene with its own camera gets the whole canvas, unless it has one for each side. */
  setViews(views: readonly View[]): void {
    this.views = views;
    const shown = this.game && isOwn(this.game) && !this.game.sides ? FULL_VIEW : views;
    if (this.game && isOwn(this.game)) this.game.from?.(views[0] ?? FULL_VIEW[0]!);
    for (const p of this.panes) {
      this.scene.remove(p.aids.group);
      disposeTree(p.aids.group);
    }
    this.panes = shown.map((view) => ({ view, camera: new PerspectiveCamera(50, 16 / 9, this.near, 200), aids: new AidsMesh(), x: 0, w: 1, h: 1, pose: null }));
    for (const p of this.panes) this.scene.add(p.aids.group);
    this.resize();
    this.effects.clear();
    this.shake.stop();
    this.winner = null; // a cut is to another match
    this.tape.clear();
    this.again = null;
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
    if (c.roll) camera.rotateZ(-c.roll);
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

  /** Draw a frame. `aids`: what to show the human players in each view, null or nothing for none. What it returns happens once more now, in a replay. */
  render(view: GameView, dt: number, aids: readonly (Aids | null)[]): readonly GameEvent[] {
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
      return NOTHING;
    }
    if (game && view.replay) {
      this.again ??= this.beginAgain(game, view.replay);
      if (this.again !== 'none') return this.renderAgain(game, this.again, view.replay, shake);
    } else {
      if (this.replaying) this.anew(game);
      this.again = null;
      this.tape.watch(view);
    }
    if (view.atServeBoundary) this.winner = null;
    this.play(game, view, dt);
    this.panes.forEach((p, i) => {
      if (game) {
        const target = this.target(p, game, view);
        p.pose = p.pose ? easePose(p.pose, target, dt) : target;
        this.aim(p, turnPose(p.pose, p.view.side), shake);
        this.turnTo(game, p.view.side);
      }
      p.aids.update(aids[i] ?? null, view.players, p.camera, dt);
      this.effects.face(p.camera.position);
      this.draw(p);
    });
    return NOTHING;
  }

  /** The figures, the ball and all that moves around them go on by `dt`. */
  private play(game: CourtScene | null, view: GameView, dt: number): void {
    const serve = game?.serve ?? 'hand';
    const held = game?.held(view.scene) ?? null;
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
    this.players.forEach((m, slot) => this.effects.swing(slot, shown.has(slot) ? m.edge() : null, dt));
    game?.update(view.scene, dt, inHand);
    if (game?.ball === null) this.effects.noTrail();
    this.effects.update(game?.ball === undefined ? view.ball : game.ball, dt);
  }

  /** What stands around the court is built to be seen from side 0, and the light comes with it. */
  private turnTo(game: CourtScene, side: Side): void {
    game.surroundings.rotation.y = this.scene.environmentRotation.y = side === 0 ? 0 : Math.PI;
  }

  /** Everyone and everything is somewhere else now: nothing may be left of where it was. */
  private anew(game: CourtScene | null): void {
    for (const p of this.players) p.reset();
    for (const p of this.panes) p.pose = null;
    this.effects.clear();
    this.shake.stop();
    this.winner = null;
    game?.cut();
  }

  private beginAgain(game: CourtScene, r: ReplayView): Again | 'none' {
    const reel = this.tape.cut(r, game.again);
    if (!reel) return 'none';
    this.anew(game);
    const places = (clock: number, who: (p: CorePlayerView) => boolean): Vec3[] => reel.at(clock).players.filter(who).map((p) => p.pos);
    const low = lowAt(r, game.cameras.low, places(r.hit.clock, (p) => p.slot !== r.hit.slot), places(r.down.clock, (p) => p.team !== sideOf(r.hit.slot)));
    const from = r.hit.clock - REPLAY.before;
    const again = { reel, clock: Math.max(reel.start, from - RUN_IN.sec) - 1e-6, low };
    // Seen from later on only: until then they stand as they were first seen.
    if (again.clock >= from) for (let t = 0; t < RUN_IN.sec; t += RUN_IN.step) this.play(game, reel.at(reel.start), RUN_IN.step);
    while (again.clock < from) this.goOn(game, again, Math.min(from, again.clock + RUN_IN.step), false);
    return again;
  }

  /** On to `clock`, and at what happens until then just when it does. */
  private goOn(game: CourtScene, again: Again, clock: number, shake = true): GameEvent[] {
    const events = again.reel.between(again.clock, clock);
    for (const { clock: at, e } of events) {
      this.playAgain(game, again, at);
      this.show(e, shake);
    }
    this.playAgain(game, again, clock);
    return events.map(({ e }) => e);
  }

  private playAgain(game: CourtScene, again: Again, clock: number): void {
    const dt = clock - again.clock;
    if (dt <= 0) return;
    again.clock = clock;
    this.play(game, again.reel.at(clock), dt);
  }

  private renderAgain(game: CourtScene, again: Again, r: ReplayView, shake: { x: number; y: number }): GameEvent[] {
    const events = this.goOn(game, again, r.clock);
    const { whole: p } = this;
    this.aim(p, turnPose(lowPose(r, again.low, again.reel.ball(r.clock), game.cameras.low, reducedMotion()), again.low.side), shake);
    this.turnTo(game, again.low.side);
    this.effects.face(p.camera.position);
    this.draw(p);
    return events;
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
    const has = window.devicePixelRatio ** 2 * w * h;
    if (has !== this.had) this.pace.begin(); // another window, another try
    this.had = has;
    this.shade();
    this.renderer.setPixelRatio(this.sharp());
    this.renderer.setSize(w, h, false);
    const n = this.panes.length;
    this.renderer.setScissorTest(n > 1);
    const put = (p: Pane, from: number, to: number): void => {
      p.x = Math.round(w * from);
      p.w = Math.round(w * to) - p.x;
      p.h = h;
      p.camera.aspect = p.w / h;
      p.camera.updateProjectionMatrix();
    };
    this.panes.forEach((p, i) => put(p, i / n, (i + 1) / n));
    put(this.whole, 0, 1);
  }
}
