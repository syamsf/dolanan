import type { Desk } from './audio.ts';
import type { BallKind, Blade, HitKind, ItemBuzz, Pad, SwordKind, TableKind, TableState } from '../shared/protocol.ts';
import type { Lane } from './aim.ts';
import type { View } from './follow.ts';
import type { Object3D } from 'three';
import type { Say, Words } from './lang.ts';
import type { Calibration } from './calibration.ts';
import type { GuideStep } from './guide/clips.ts';
import type { HowStep } from './howTo.ts';
import type { MatchLog } from './matchlog.ts';
import type { SceneBlend } from './online/blend.ts';
import type { Reach } from './reach.ts';
import type { ReplayView } from './replay.ts';
import type { SkyLight } from './render/skyLight.ts';
import type { Difficulty } from './types.ts';
import type { Vec3 } from './vec.ts';
import type { Word } from './words.ts';

export type { Difficulty };
export type Quality = 'perfect' | 'good' | 'weak';
export type { HitKind };
export const TEAM_NAME = ['Team A', 'Team B'] as const;

/** `roll`: how far it leans to its right side, rad. */
export interface CameraPose { pos: Vec3; look: Vec3; fov: number; roll?: number }

export interface GameConfig {
  mode: 'singles' | 'doubles';
  length: number;
  controllers: Record<number, 'human' | 'ai'>;
  /** Who plays, when that is not everyone `mode` has room for. */
  slots?: readonly number[];
  /** Solo 2v2: one person swings for both players of team 0. */
  pair?: boolean;
  difficulty: Difficulty;
  seed: number;
  /** How late the screen shows the picture, s: a human's swing is judged as made that much earlier. */
  screenDelay?: number;
  /** What the people are called, by slot, for a sport that says so. */
  names?: Readonly<Record<number, string>>;
  /** Who of them plays by keyboard, and has no phone of their own to look at. */
  keys?: readonly number[];
  /** Someone's first match in a sport that begins more gently then. */
  gentle?: boolean;
  /** The sport's other way to play it (Game.special). */
  special?: boolean;
  /** ... or its third way, a run for one player (Game.special.more). */
  challenge?: true;
  /** ... or against one of the sport's named opponents, by `id` (Game.special.foes). */
  foe?: string;
  /** ... or with items, where that is a way beside the other one (Game.special.plus). */
  items?: true;
  /** Told what happens, for the record; it never changes the match. */
  log?: MatchLog;
}

/** The slots that play, in order. */
export const slotsOf = ({ mode, slots }: Pick<GameConfig, 'mode' | 'slots'>): readonly number[] => slots ?? (mode === 'doubles' ? [0, 1, 2, 3] : [0, 2]);

/** What a court sport is played with. */
export type CourtInput =
  | {
    kind: 'swing'; ageSec: number; arrivedMs?: number; power: number; side: 'fore' | 'back' | 'auto'; shot?: string; aim?: number; tip?: number;
    /** The player's learned aim this swing's direction matches (core/aim.ts); absent = aim by timing. */
    lane?: Lane;
    /** The player asked for a drop shot (the button on the phone). */
    drop?: boolean;
    /** Where the player sends it, from -1, their left, to 1, their right (core/steer.ts); absent = aim by timing. */
    steer?: number;
    /** What the phone said of the direction, degrees; for the record only (`lane` and `steer` are what count). */
    point?: number; head?: number; way?: number;
  }
  | { kind: 'serveReady'; ageSec?: number; arrivedMs?: number };
/** In a match with items: the next hit uses what their side holds; once more, and it does not. */
/** ... or the next ball or arrow does, in a sport of turns (core/bags.ts). */
export interface ItemInput { /** `power`: with a full meter, the next hit is the great shot */ kind: 'use' | 'power'; ageSec?: number; arrivedMs?: number }

/** What a sport of aiming first and then throwing is played with. */
export type LaneInput =
  /** Step sideways and turn, + = right; goes on until the next one says otherwise. */
  | { kind: 'aim'; move: -1 | 0 | 1; turn: -1 | 0 | 1; /** how long before now */ ageSec?: number }
  /** `power`: 0..1. `curve`: from -1, to the right, to 1, to the left. */
  | { kind: 'throw'; power: number; curve: number }
  /** How far the player's own arm is, for the one on screen: 0 ready, 1 fully back, towards 2 swinging forward; null = not throwing. */
  | { kind: 'arm'; swing: number | null }
  /** A throw as the phone measured it: the arm's speed, deg/s, the wrist's turn, degrees, + to the left, and the swing's compass heading. */
  | { kind: 'release'; dps: number; twist: number; dir?: number; /** how long before now it was made */ ageSec?: number }
  /** Where the player tilts their phone, to steer a golden ball: from -1, to the left, to 1. */
  | { kind: 'tilt'; to: number }
  /** The computer's turn need not be seen. */
  | { kind: 'skip' };

/** What a sport with a bow is played with. Angles in degrees from where the pull began, + = right and up. */
export type BowInput =
  /** Keys that are held: to aim, and the string. Goes on until the next one says otherwise. */
  | { kind: 'keys'; x: -1 | 0 | 1; y: -1 | 0 | 1; pull: boolean }
  /** How far the string is back, 0..1; null = let down without a shot. */
  | { kind: 'draw'; pull: number | null; yaw: number; pitch: number }
  | { kind: 'loose'; pull: number; yaw: number; pitch: number; phone?: ArrowPhone };

/** A shot as the phone measured it, degrees and s: how it was held, how unsteady the hand was, how far lifting the finger moved it, since the pull began, and how late the shot came. */
export interface ArrowPhone { hold: 'upright' | 'flat'; shake: number; jerk: number; sec: number; ageSec: number }

/** What a sport with a sword is played with. `x`, `y`: to the player's right and up. `strength`: 0..1. */
export type SwordInput =
  /** How the sword is held: how far its tip is to the side of and above the hand, for a sword of length 1. Goes on until the next one says otherwise. */
  | { kind: 'hold'; x: number; y: number }
  /** A swing, by the way its tip goes. */
  | { kind: 'cut'; x: number; y: number; strength: number; /** how long before now it was made */ ageSec?: number; /** from a key that was held (Game.moves.winds): `strength` is how long */ keyed?: true }
  | { kind: 'stab'; strength: number; ageSec?: number; /** how far its tip came down meanwhile, deg; less than 0: it went up */ dip?: number; keyed?: true }
  | BladeInput;

/**
 * The sword as a phone holds it, about 100 times a second. `way`: where it points, of length 1: right, up, and back, as its player sees it.
 * `spin`: how it turns, rad/s, about the same three. `speed`: how fast its tip goes, deg/s, and `sweep`: which way, while it is quick.
 * `aimed`: the player has shown where the other one is since the salute began. `lies`: how far the phone's right side and its top are lower than they would be if it lay flat, its
 * screen up, degrees: against gravity, so this never drifts.
 */
export interface BladeInput { kind: 'blade'; way: Vec3; spin: Vec3; speed: number; sweep: { x: number; y: number } | null; aimed: boolean; ageSec: number; lies?: { x: number; y: number } }

/** What a game at a table is played with. */
export type TableInput =
  /** Something on the phone was chosen: 'item:<id>', 'at:<slot>', 'take:<id>', 'use', 'back', 'touch', 'skip' (a count); at a stall 'good:<id>', 'buy', 'own:<place>', 'left', 'right', 'sell', 'fresh', 'leave'; after a night 'home', 'on'. In other games 'card:<n>': a card on the screen was clicked on. */
  | { kind: 'choose'; what: string }
  /** A thumb on the phone (Pad in src/shared/protocol.ts): where a stick is, or how far it has turned in all. In other games than those at a table also a button is `choose`. */
  | { kind: 'pad'; x: number; y: number }
  /** Where the hand is, -1 back to 1 forward. */
  | { kind: 'reach'; along: number }
  /** `tab`: from the things to the gun, and back. */
  | { kind: 'key'; key: 'left' | 'right' | 'act' | 'back' | 'tab'; down: boolean };

/** A sport ignores what it has no use for. */
export type PlayerInput = CourtInput | ItemInput | LaneInput | BowInput | SwordInput | TableInput;

/** `stumble`: how much of a stumble is left, 1 just after an off-balance hit down to 0. */
/** `goal`: where the player is running to. */
export interface CorePlayerView { slot: number; team: 0 | 1; pos: Vec3; swinging: number; owner: boolean; stumble?: number; goal?: Vec3 }

/**
 * The next hit: who plays it, how long until the ideal moment (negative once past) and where. A swing
 * within `perfectSec` of that moment is perfect. `swung`: its one judged swing is already made.
 * `planned`: when and where the racket will really meet the ball, once that is settled: for the computer from
 * the start, unless it has to wait for the ball to be playable; for a person once their swing is made. With `miss`
 * that is where the computer swings in vain; `seen`: it has been hit there, and this is a replay. `fooled`: the computer still stands there, taken in by the last shot.
 * `hidden`: whoever plays it is not to be told when and where yet.
 */
export interface ContactView { slot: number; inSec: number; pos: Vec3; perfectSec: number; swung: boolean; planned?: { inSec: number; pos: Vec3; miss?: true; seen?: true } | null; fooled?: true; hidden?: true }

/** Something won in a match with items (badminton's Game.special). Its name is a word: WORDS. */
export type ItemKind = 'fire' | 'wind' | 'twin' | 'glue';
/** What a side holds, the older one first, at most two. `set`: the next hit uses it. */
export interface SideItems {
  held: readonly ItemKind[];
  set?: true;
  /** How full its meter is, 0 to 100; and `great`: the next hit is the great shot. */
  power: number;
  great?: true;
}

/** The scoreboard, team A first. `games` is null in a sport without them. `items`: what each team holds, in a match with items. */
export interface HudScore { games: [number, number] | null; points: [string, string]; serving: 0 | 1; items?: [SideItems, SideItems] }

export interface GameView {
  phase: string;
  /** Match time, s, in a sport that shows points once more: it stands still when the match does. */
  clock?: number;
  /** The end of the point is shown once more: which moment of it now. */
  replay?: ReplayView | null;
  /** Slot asked to serve now, else null. */
  serveWaitSlot: number | null;
  /** ... but not yet: what they do now is still about the replay before it, so their phone does not ask for a serve. */
  serveLater?: boolean;
  /** Safe moment for a rejoining human to take a slot back. */
  atServeBoundary: boolean;
  paused: boolean;
  players: CorePlayerView[];
  /** Phone score line. */
  scoreLabel: string;
  hudScore: HudScore;
  /** Results screen score. */
  resultLabel: string;
  /** What the results screen says of the winner, where it is not just who that is. */
  title?: string;
  /** What the results screen says in a game with `words`, instead of all that: each screen puts it into its own language. */
  ending?: { title: Say; lines: Say[] };
  /** ... and what the phone of a player at a table says then, in one sentence. */
  farewell?: Say;
  /** ... or each of theirs, by slot, where they do not say the same. */
  farewells?: ReadonlyMap<number, Say>;
  /** How far a single player got, for their best so far. */
  progress?: { done: number; of: number };
  /** What a run came to, or would if it were left now: the most of each is kept, for each level. */
  best?: { key: string; value: number }[];
  winner: 0 | 1 | null;
  /** In a sport played each for themselves, who won: several after a draw. `winner` then only says that it is over. */
  winners?: readonly number[];
  /** ... and everyone's score so far, by slot. */
  totals?: ReadonlyMap<number, number>;
  /** ... and what each holds, by slot, in a match with items. */
  bags?: ReadonlyMap<number, SideItems>;
  /** ... and who steers their ball with the phone now. */
  steering?: number;
  /** ... and what a rival has sent whoever has their turn, until their ball or arrow goes. `blows`: which way the wind goes, + = to the right. */
  sent?: { slot: number; from: readonly number[]; items: readonly ItemKind[]; blows: number };
  /** Whose phone has yet to show where the other one is, by slot. */
  unaimed?: readonly number[];
  /** A computer's turn that a player may skip. */
  skippable?: boolean;
  /** Where the ball or shuttle is, while there is one. */
  ball: Vec3 | null;
  contact: ContactView | null;
  /** Where the shot in flight first comes down on the other side; null once down, or if it never gets there. */
  landing: { team: 0 | 1; pos: Vec3 } | null;
  /** An AI player about to smash, and how long until it swings. */
  threat: { slot: number; inSec: number } | null;
  /** The player about to get a weak shot they can punish. */
  chance?: number | null;
  /** What the phone in each slot says to do now, in both languages, in place of Game.moves.how. */
  hows?: ReadonlyMap<number, readonly [en: string, id: string]>;
  /** ... and what there is to touch on it. */
  pads?: ReadonlyMap<number, Pad>;
  /** Whose phone has the string of a bow to pull instead, in a game of quick moves: aimed and let go as there (`draw` and `loose` of BowInput). */
  pulls?: number;
  /** What the phone in each slot shows, in a game at a table. */
  phones?: ReadonlyMap<number, TableState>;
  /** The game's own view, for its GameScene. */
  scene: unknown;
  /** The same for other screens, where something in it is only for whoever sits at the first one. */
  elsewhere?: unknown;
}

/**
 * A throw and what came of it. `frame` and `ball` count from 1; `fresh`: the first ball at a full rack. `x`: from the
 * middle, m, + = right; `angle`: the way it went, rad, and `aimed`: the way a player had turned; `speed`: m/s;
 * `curve`: from -1, to the right, to 1. `stood` and `left`: the pins before and after. `phone`: as it was measured.
 */
export interface ThrowFacts {
  slot: number; ai: boolean; frame: number; ball: number; fresh: boolean;
  x: number; angle: number; aimed: number | null; speed: number; curve: number; gutter: boolean;
  stood: readonly boolean[]; left: readonly boolean[];
  phone: { dps: number; twist: number; dir?: number; ageSec?: number } | null;
}

/**
 * An arrow and what came of it. `target` and `arrow` count from 1; `dist`: m; `wind`: m/s, + = to the right; `yaw`, `pitch`: the
 * aim, degrees; `dx`, `dy`: from the target's middle, or the nearest balloon's, where it crossed its plane, m, + = right and up, null when it did not or
 * hit a kite. `kind`: what stood there; `lull`, `gust`: the wind there at its weakest, and at the height of the gust then, m/s;
 * `golden`: it counts double, which `points` does not say.
 */
export interface ArrowFacts {
  slot: number; ai: boolean; target: number; arrow: number; dist: number; moving: boolean; kind: string; wind: number; lull: number; gust: number; golden: boolean;
  yaw: number; pitch: number; pull: number; dx: number | null; dy: number | null; points: number; kite: boolean; phone: ArrowPhone | null;
}

/**
 * A swing or stab and what came of it. `round` counts from 1; `clock`: s into it; `line` and `guard`: degrees, as the one who swings sees them,
 * `guard` null when there was none; `strength`: 0..1; `push`: how far it pushed, m, and `edge`: how much deck was left behind the other one before;
 * `wild`: one too many at once; `full`: with a full sword; `timely`: blocked by a guard that got there at the last moment; `ageSec`: how late it, or for the computer the news of its rival's guard, came.
 */
export interface StrikeFacts {
  slot: number; ai: boolean; round: number; clock: number; stab: boolean; line: number; strength: number; guard: number | null;
  came: 'hit' | 'counter' | 'glance' | 'blocked' | 'clash'; push: number; edge: number; wild: boolean; full: boolean; timely: boolean; ageSec: number;
}

/**
 * A move in a sport of quick moves, and what came of it: for the record only. Columns MOVE in src/shared/matchData.ts, where the words are too. `late`: how late it was,
 * s, less than 0 when early. `age`: how long its news took. `part`: the round, hole or ball it was in, where the sport has no points.
 */
export interface MoveFacts {
  slot: number; ai: boolean; what: string; came: string; faced?: string | undefined; asked?: string | undefined; way?: string | undefined; late?: number | undefined; strength?: number | undefined; age?: number | undefined; part?: number;
  more?: Readonly<Record<string, number | null | undefined>>;
}

/** A shot at a table, or a thing that was used, and what came of it: for the record only, for it says what somebody knew. Columns ACT in src/shared/matchData.ts. */
export interface ActFacts {
  slot: number; ai: boolean; round: number; load: number; night: number | null; what: string; target: number | null; live: boolean | null; sort: string | null;
  good: number | null; seen: boolean | null; lost: number; lit: number; left: number; points: number | null; how: 'phone' | 'touch' | 'keys' | 'alone' | 'doll' | 'carbon'; took: number | null;
}
/** How somebody's run stands. Columns RUN there. */
export interface RunFacts { slot: number; nights: number | null; points: number; kept: boolean | null; charms: readonly string[]; masks: readonly string[] | null; earned: number; spent: number; bought: readonly string[] }

export type GameEvent =
  /** `hard`: a shot worth celebrating (a smash, say). `pos`: where the ball left the racket. */
  | { type: 'hit'; slot: number; quality: Quality; label: string; hard: boolean; pos: Vec3; kind?: HitKind; /** what was used for it: one, or a mix of two */ items?: readonly ItemKind[]; /** the great shot, or one that was answered */ great?: 'shot' | 'back' }
  | { type: 'swingMissed'; slot: number; why: 'early' | 'late' | 'lag' }
  /** `team`: whose good news it is, if anyone's. `other`: what the other team reads at a screen of its own. */
  | { type: 'toast'; text: string; team?: 0 | 1; other?: string; /** on a split screen each half has its own, `text` in the half of `team` and `other` in the other one; '' is nothing */ each?: true; /** smaller, below it */ note?: string; /** a great moment */ big?: boolean }
  | { type: 'point'; team: 0 | 1 }
  | { type: 'match'; team: 0 | 1 }
  /** In a sport of throwing: a throw, now that it is counted. For the record only. */
  | { type: 'thrown'; throw: ThrowFacts }
  /** The same in a sport with a bow. */
  | { type: 'arrow'; arrow: ArrowFacts }
  /** The same in a sport with a sword. */
  | { type: 'strike'; strike: StrikeFacts }
  /** The same in a sport of quick moves. */
  | { type: 'moved'; move: MoveFacts }
  /** The same at a table; `round`: one is over, and what was told of it may be stored. */
  | { type: 'act'; act: ActFacts }
  | { type: 'run'; run: RunFacts }
  | { type: 'round' }
  /** What a player feels in their phone, apart from hits. */
  | { type: 'buzz'; slot: number; kind: BallKind | SwordKind | TableKind | ItemBuzz; quality?: 'perfect' | 'good' | 'weak' }
  | { type: 'fx'; name: string; pos?: Vec3; data?: unknown };

export interface GameMatch {
  readonly view: GameView;
  input(slot: number, i: PlayerInput): void;
  step(dt: number, nowMs?: number): GameEvent[];
  setPaused(p: boolean): void;
  setController(slot: number, c: 'human' | 'ai'): void;
  /** What lies between the player in `slot` and the match; until it is said, `screenDelay` and nothing else. */
  setReach?(slot: number, r: Reach): void;
  /** In a match with items: who has no button to use them with, so that theirs go off by themselves. */
  setButtonless?(slots: readonly number[]): void;
  /** The match is over or dropped: let go of what it holds outside JavaScript's own memory. */
  dispose?(): void;
}

/** `pins`: how many fell at once. `stopRoll`: the ball is not rolling any more. `creak`: a string tightens; `loose`: an arrow goes; `thud`: it hits, `rustle`: ... a hedge, `pop`: ... a balloon. `foam`: a soft sword on a player, `clack`: on another one; `whoosh`: it swings, so fast (0..1). `crash`: a ball into pins, so hard (0..1); `tense`: will it fall?; `fanfare`: something great, from 1 to 3. `own`: a sport makes it itself. */
export type SoundCue = 'bounce' | 'net' | 'cheer' | 'roll' | 'stopRoll' | 'gutter' | 'creak' | 'loose' | 'thud' | 'rustle' | 'pop' | 'foam' | 'clack' | 'splash' | 'tense' | 'bump' | 'lights' | { pins: number } | { whoosh: number } | { crash: number } | { fanfare: number } | { own: (d: Desk) => void };

/** The colour far away, and how far off things start and finish fading into it, m. `light`: what comes from it from all round, for a scene that wants that. */
export interface Sky { background: string; fogNear: number; fogFar: number; light?: SkyLight }

/**
 * The core plays the hit sound for `hit` (by quality and hardness) and the cheer for `point` itself;
 * `sound` maps only `fx` events.
 */
interface Scenery {
  readonly root: Object3D;
  /** A scene with its own camera may give another one later. */
  readonly sky: Sky;
  update(view: unknown, dt: number): void;
  onEvent(e: GameEvent): void;
  sound(e: GameEvent): SoundCue | null;
  /** What comes next is another match: go there at once. */
  cut(): void;
}

/** A court: the core draws the players, the ball's trail and the play aids in it. */
export interface CourtScene extends Scenery {
  /** The colour of the trail behind the ball. */
  readonly trail: string;
  /** Where the ball leaves its trail, in a scene that does not always draw it where the match has it; null while it leaves none. */
  readonly ball?: Vec3 | null;
  /** Its origin is the hand; its +y runs from the grip to the head. */
  racket(): Object3D;
  /** How the players move. */
  readonly style: 'tennis' | 'badminton';
  /** For showing a point once more: a view between two moments, and one with the ball at another place. */
  readonly again: { blend: SceneBlend; ball(view: unknown, pos: Vec3): unknown };
  /** How a serve starts: hit out of the hand, or tossed up first. */
  readonly serve: 'hand' | 'toss';
  /** Where the server holds the ball before serving, as it is drawn; null when nobody does. */
  held(view: unknown): Vec3 | null;
  /** `inHand`: false while the server's hand is still on its way to the held ball, which is not to be seen then. */
  update(view: unknown, dt: number, inHand?: boolean): void;
  /** What stands around the court, and the sun: built to be seen from side 0, so it is turned round for side 1. */
  readonly surroundings: Object3D;
  /**
   * All as for side 0. `solo` follows a lone player, and so does `half`, on half a screen (HALF_ASPECT): `one`
   * player or `two`. `at` is where to look after (see focusOn).
   */
  cameras: { solo: (at: Vec3) => CameraPose; broadcast: CameraPose; /** for a replay: how far beside the middle it stands, and behind where the ball lands, m */ low: { x: number; back: number }; half: { one: (at: Vec3) => CameraPose; two: (at: Vec3) => CameraPose } };
}

/** A scene that draws its own players and steers the camera itself. */
export interface OwnScene extends Scenery {
  /** Every sky it will ever have, if there are several: their light is made before the first picture. */
  readonly skies?: readonly Sky[];
  /** How much of the light of its sky there is now, 0..1; all of it when it does not say. */
  readonly skyLeft?: number;
  /** It can be seen from each side, and from both at once; without, it is always one whole picture. */
  readonly sides?: true;
  /** How the picture is taken, where the usual way does not suit it. `near`: how close to the camera things may be, m. */
  readonly film?: { tone: 'aces'; exposure: number; near: number };
  /** From where it is seen from now on, in a scene without `sides`: `solo`, from the seat of the one player in front of this screen; else by all of them. */
  from?(view: View): void;
  /** It makes the sound of a `hit` itself: what the core has for that is a racket's. */
  readonly ownHits?: true;
  /** What was heard since it was asked last that no event tells of. */
  noises?(): readonly SoundCue[];
  /** `at`: the picture it is for, in a scene with `sides`: asked for once a frame, just before that picture is drawn. */
  camera(view: unknown, dt: number, at?: View): CameraPose;
}

export type GameScene = CourtScene | OwnScene;

/** A sport's own scoreboard, in place of the usual one. `names`: each player's, by slot. */
/** `from`: as for OwnScene. */
export interface GameBoard { readonly root: HTMLElement; from?(view: View): void; update(scene: unknown, names: ReadonlyMap<number, string>, /** GameView.bags */ bags?: ReadonlyMap<number, SideItems>): void }

/** What a game is, for finding it among many. */
export type Kind = 'sports' | 'traditional' | 'table';

export interface Game {
  id: string;
  name: string;
  kind: Kind;
  /** What one does in it, in one short line. Its pictures stand beside its code: tile.jpg and panel.jpg (`npm run pictures`). */
  line: string;
  lengths: { value: number; label: string }[];
  defaultLength: number;
  lengthTitle?: string;
  /** Another way to play it, to choose in the lobby: what the choice is about, and both its names. `more`: a third way, a run (GameConfig.challenge), only together with `solo`. `friends`: what friends may choose in place of these; `solo`: only for one player; `length`: it always has this one. */
  special?: { title: string; off: string; on?: string; /** opponents to choose among, each with what to know of them; and the same of the run */ foes?: readonly { id: string; name: string; line: readonly [en: string, id: string] }[]; runLine?: readonly [en: string, id: string]; more?: string; friends?: string; solo?: true; length?: number; /** what is played then has items, and the lobby a guide to them (core/itemsCard.ts) */ items?: true; /** one more way beside the other, with items (GameConfig.items) */ plus?: string };
  serve: 'toss' | 'swing';
  /** All it says, in both languages, for GameView.ending. Among them `again`, for the button below it. */
  words?: Words;
  createMatch(cfg: GameConfig): GameMatch;
  createScene(): GameScene;
  /** GameView.scene between two moments, for a screen that is sent only some of them. */
  blend: SceneBlend;
  createBoard?(): GameBoard;
  /** The phone shows a drop-shot button. */
  dropShot?: true;
  /** One person can play for a whole pair against two AI players. */
  soloPair?: true;
  /** The AI settings and tuning numbers a match at this level is played with, for the record; `special`: played the other way. */
  tuning?: (d: Difficulty, special?: boolean) => unknown;
  /** Its own code, for a game that is fetched only when it is picked (core/lazy.ts): `load` does it too. */
  code?: () => Promise<void>;
  /** To be done before the first match and scene, for a sport that needs something big. */
  load?: () => Promise<void>;
  /** Aimed and thrown, with the phone's buttons for that (LaneInput), not swung at. */
  throws?: true;
  /** Shot with a bow (BowInput). */
  bow?: true;
  /** Fought with a sword (SwordInput). */
  sword?: true;
  /**
   * Played with quick moves: up, down, sideways, and ahead. The phone says how it is held and turned as a sword does (SwordInput: a `cut` is such a
   * move, by the way the top of the phone goes), and the keyboard the same and which keys are held (`keys` of BowInput).
   */
  moves?: { /** a move slower than this, deg/s, is none; 400 where it is left out. Where nobody winds up it may be less */ quick?: number; /** the speed of the strongest push, m/s, where more than a sword needs is to be told apart */ push?: number; /** what the phone says of how to hold it */ how: readonly [en: string, id: string]; /** from the keyboard also leaning to a side and a guard (`hold`), with keys of their own */ leans?: true; /** a key winds up while it is held, and the move is made when it is let go */ winds?: true };
  /** Played at a table: things are chosen on the phone and moved with it (TableInput). `hand`: reads one phone. */
  table?: { hand(): { feed(m: Blade, job: string | null): number | null } };
  /** Two in front of one screen see one picture of it all, not half of the screen each. */
  whole?: true;
  /** Said before it is played on the public site, where anyone may come by. */
  warning?: readonly [en: string, id: string];
  /** No crowd to be heard. */
  quiet?: true;
  /** One against one only. */
  two?: true;
  /** Everyone plays for themselves, not in two teams. */
  each?: true;
  /** ... all at once and always four: the computer has the places where nobody is. `usual`: only when it is played the usual way (special). */
  full?: true | 'usual';
  /** ... in a colour of their own, by slot. */
  colors?: readonly string[];
  /** How to play it from the keyboard, for the lobby. */
  keys?: string;
  /** How to hold the phone, in moving pictures, for the lobby. */
  guide?: readonly GuideStep[];
  /** How it is played, in three pictures: before the first match of it, and from the lobby. */
  howTo?: readonly HowStep[];
  /** The lobby's words about it in Indonesian; what is left out stays English. `guide`: the text of each step. */
  indonesian: { name: string; line: string; keys?: string; guide?: readonly string[]; special?: { title: string; off: string; on?: string; more?: string; friends?: string; plus?: string } };
  /** Guided calibration for this game, if it has one. */
  calibration?: Calibration;
}

/** A game without its scene: what the session needs (and what exists before a game's scene is written). */
export type GameRules = Omit<Game, 'createScene' | 'createBoard'>;
