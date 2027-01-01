import { el } from '../../core/ui.ts';
import type { GameParts } from '../../core/lazy.ts';
import type { SceneBlend } from '../../core/online/blend.ts';
import { loadPeople } from '../../core/render/person/people.ts';
import { PLAYER_COLORS } from '../../core/render/player.ts';
import { createStageBoard } from '../../core/stage/board.ts';
import { createCards, type Card } from '../../core/stage/cards.ts';
import { PICKING } from '../../core/stage/pick.ts';
import { blendGasing } from './blend.ts';
import { GasingMatch, type GasingView } from './match.ts';
import { createGasingPanel } from './board.ts';
import { createGasingScene } from './render/scene.ts';
import { CHARMS, G, KIND, LEVELS, type Charm, type Kind } from './rules.ts';

const card = (key: Kind | Charm): Card => (key in KIND ? { key: `top${key[0]!.toUpperCase()}${key.slice(1)}`, name: KIND[key as Kind].name, what: KIND[key as Kind].what } : { key, ...CHARMS[key as Charm] });
interface Panel<V> { root: HTMLElement; update(v: V, names: ReadonlyMap<number, string>): void }
/** Two panels over the picture. */
const beside = <V>(a: Panel<V>, b: Panel<V>): Panel<V> => ({ root: el('div', 'stage-both', '', [a.root, b.root]), update(v, names) { a.update(v, names); b.update(v, names); } });
/** What is needed once it is played. */
export const parts: GameParts = {
  load: () => loadPeople('court'),
  createMatch: (c) => new GasingMatch(c),
  createScene: createGasingScene,
  createBoard: () => createStageBoard<GasingView>((v) => ({
    rows: v.tops.map((t) => ({
      slot: t.slot, color: PLAYER_COLORS[t.slot]!, points: String(v.points[t.slot]), hot: v.phase === 'play' && t.fury >= 100 && t.out === null,
      bars: [{ k: v.phase !== 'play' ? 0 : t.thrown === null ? t.wound : t.out !== null ? 0 : t.spin, color: '#1f9d57', label: t.thrown === null ? 'cord' : 'spinning' }, { k: v.phase !== 'play' || t.thrown === null || t.out !== null ? 0 : 1 - t.crack / 100, color: '#2f86ff', label: 'whole' }, { k: v.phase !== 'play' || t.out !== null ? 0 : t.fury / 100, color: '#ff7a1a', label: 'special' }],
    })),
    middle: `${v.round + 1}/${v.rounds}`,
  }), beside(createCards<GasingView>((v) => ({
    title: v.phase === 'top' ? 'Choose your top' : 'Choose a charm',
    left: Math.max(0, Math.ceil(PICKING.sec - v.since)),
    offers: v.offers.flatMap((o, s) => (o && v.people[s] ? [{ slot: s, color: PLAYER_COLORS[s]!, cards: o.map(card), at: v.at[s]! }] : [])),
  })), createGasingPanel())),
  blend: blendGasing as SceneBlend,
  tuning: (d) => ({ ai: LEVELS[d], bowl: G }),
};
