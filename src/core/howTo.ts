import type { Lang, Tongue } from './lang.ts';
import { overCard, type OverCard } from './overCard.ts';
import { el, switcher } from './ui.ts';

/** How a game is played, in three pictures: shown before the first match of it, and from the lobby. */

const [INK, GOLD, RED, SKY, WHITE, GREEN] = ['#1d2b45', '#ffd21f', '#d1430b', '#2f86ff', '#ffffff', '#1f9d57'];
const TURN = { up: 0, right: 90, down: 180, left: 270 } as const;
/** An arrow as it stands over the ball in a match. */
const sign = (x: number, y: number, way: keyof typeof TURN, k = 1): string =>
  `<g transform="translate(${x} ${y}) scale(${k})"><circle r="14" fill="${INK}"/><path transform="rotate(${TURN[way]})" d="M0-9 7.500-.5H3V8.500H-3V-.5H-7.500Z" fill="${WHITE}"/></g>`;
/** The ring of a match, closed (green) or still open, with the one it closes on. */
const ring = (x: number, y: number, r: number, now: boolean): string => (now ? '' : around(x, y, 13, WHITE)) + around(x, y, r, now ? '#3ddc63' : WHITE);
const around = (x: number, y: number, r: number, color: string): string =>
  `<circle cx="${x}" cy="${y}" r="${r}" fill="none" stroke="${INK}" stroke-opacity=".5" stroke-width="7"/><circle cx="${x}" cy="${y}" r="${r}" fill="none" stroke="${color}" stroke-width="4.500"/>`;
const ball = (x: number, y: number, r = 7, fill = '#c9e52c'): string => `<circle cx="${x}" cy="${y}" r="${r}" fill="${fill}" stroke="${INK}" stroke-width="2"/>`;
const phone = (x: number, y: number, turn = 0, k = 1): string =>
  `<g transform="translate(${x} ${y}) rotate(${turn}) scale(${k})"><rect x="-13" y="-25" width="26" height="50" rx="5" fill="${INK}"/><rect x="-10" y="-20" width="20" height="40" rx="3" fill="${GOLD}"/></g>`;
const big = (): string => `<rect x="26" y="6" width="66" height="106" rx="11" fill="${INK}"/><rect x="32" y="14" width="54" height="88" rx="6" fill="${GOLD}"/>`;
const thumb = (x: number, y: number): string => `<path d="M${x - 9} ${y}a9 9 0 0 1 18 0V118H${x - 9}Z" fill="#e9b48a" stroke="${INK}" stroke-width="3"/>`;
const top = (x: number, y: number, color: string): string => `<path d="M${x - 20} ${y - 4}Q${x} ${y - 18} ${x + 20} ${y - 4}Q${x + 10} ${y + 8} ${x} ${y + 22}Q${x - 10} ${y + 8} ${x - 20} ${y - 4}Z" fill="${color}" stroke="${INK}" stroke-width="3"/><path d="M${x} ${y - 12}V${y - 22}" stroke="#a9672f" stroke-width="7" stroke-linecap="round"/>`;
/** The way something goes. */
const way = (d: string, color = RED): string => `<path d="${d}" fill="none" stroke="${color}" stroke-width="5" stroke-linecap="round" stroke-linejoin="round"/>`;
const dots = (d: string): string => `<path d="${d}" fill="none" stroke="${INK}" stroke-width="3" stroke-linecap="round" stroke-dasharray="1 7"/>`;
const net = (x: number, top: number, floor: number): string => `<path d="M${x} ${top}V${floor}" stroke="${INK}" stroke-width="4"/><path d="M${x - 4} ${top}h8" stroke="${WHITE}" stroke-width="4"/>`;
const bar = (x: number, y: number, w: number, part: number, color: string): string =>
  `<rect x="${x}" y="${y}" width="${w}" height="13" rx="6.500" fill="${WHITE}"/><rect x="${x}" y="${y}" width="${w * part}" height="13" rx="6.500" fill="${color}"/><rect x="${x}" y="${y}" width="${w}" height="13" rx="6.500" fill="none" stroke="${INK}" stroke-width="2.500"/>`;

const PICTURES = {
  /** The ring closes on the ball. */
  ring: ring(32, 40, 25, false) + ball(32, 40) + way('M62 59h10M67 54l6 5-6 5', INK) + ring(94, 80, 12, true) + ball(94, 80),
  /** A low ball and a high one. */
  heights: `<path d="M4 106H114" stroke="${INK}" stroke-width="4" stroke-linecap="round"/>` + net(59, 70, 106) + ball(30, 88) + sign(30, 60, 'up') + ball(88, 24) + sign(88, 54, 'down'),
  /** The strip at the net where it has to bounce, from the side. */
  kitchen: `<rect x="14" y="100" width="46" height="8" fill="#f0a33c"/><rect x="60" y="100" width="46" height="8" fill="#f0a33c"/><path d="M2 108H116" stroke="${INK}" stroke-width="4"/>` + net(60, 66, 100) + dots('M98 52Q66 24 40 94Q30 60 20 58') + ball(20, 58) + ring(20, 58, 14, true),
  /** Off the glass behind you. */
  glass: `<rect x="96" y="14" width="9" height="94" rx="3" fill="#a9d8ff" stroke="${INK}" stroke-width="2.500"/><path d="M4 108H112" stroke="${INK}" stroke-width="4"/>` + dots('M8 30Q36 40 52 100Q74 58 92 50Q74 50 60 74') + ring(28, 52, 13, false) + ring(60, 74, 13, true) + ball(60, 74),
  /** What the colour of the ball says. */
  spin: dots('M6 34Q50 4 78 48') + ball(82, 54, 10, '#ff8a1f') + way('M100 36v28M93 57l7 8 7-8', '#ff8a1f') + dots('M6 92Q46 66 78 90') + ball(84, 92, 10, SKY) + sign(107, 92, 'up', 0.75),
  /** Lift, then down. */
  jump: phone(28, 74) + way('M28 40V12M18 22 28 11l10 11') + way('M50 60h12M57 54l7 6-7 6', INK) + phone(90, 44) + way('M90 78v28M80 96l10 11 10-11'),
  /** Two hands over a net, and the ball stopped. */
  block: net(59, 48, 110) + phone(36, 34, 0, 0.9) + way('M36 100V70M27 79l9-10 9 10') + ball(76, 28) + way('M108 10 88 22M97 11 87 22l14 3', INK),
  /** A thumb on the phone, that slides. */
  stick: big() + `<circle cx="59" cy="66" r="19" fill="${WHITE}" stroke="${INK}" stroke-width="3"/>` + thumb(66, 78) + way('M36 40H20M27 32l-8 8 8 8') + way('M82 40h16M91 32l8 8-8 8'),
  /** ... ahead: a little, and further. */
  ahead: big() + `<circle cx="59" cy="72" r="19" fill="${WHITE}" stroke="${INK}" stroke-width="3"/>` + thumb(59, 76) + way('M59 46V24M49 33 59 22l10 11') + way('M102 84V58M95 65l7-8 7 8', INK) + way('M102 46V12M92 23l10-12 10 12'),
  /** A thumb that holds a button. */
  button: big() + `<rect x="40" y="52" width="38" height="24" rx="8" fill="${RED}" stroke="${INK}" stroke-width="3"/>` + thumb(68, 80) + ring(98, 24, 12, true) + dots('M78 46 88 34'),
  breath: bar(12, 24, 94, 0.9, GREEN) + bar(12, 48, 94, 0.14, '#f0a81c') + `<path d="M34 104c0-16 10-22 24-22s26 8 26 22" fill="none" stroke="${SKY}" stroke-width="5" stroke-linecap="round"/><path d="M46 104c0-9 4-13 12-13s14 5 14 13" fill="none" stroke="${SKY}" stroke-width="4" stroke-linecap="round" opacity=".6"/>`,
  /** A bowl from above with its ways out, and one top that is left. */
  goal: `<circle cx="59" cy="59" r="48" fill="#f0a35c" stroke="${RED}" stroke-width="7"/><path d="M98 86 112 96M20 86 6 96M59 11V-4" stroke="#dfe6f1" stroke-width="13"/>` + top(59, 62, '#ff6a2b') + way('M88 78l16 11M92 92l12-3-3-12') + way('M30 78 14 89M26 92l-12-3 3-12') + `<path d="M59 18l4 8 9 1-6.500 6 1.500 9-8-4-8 4 1.500-9-6.500-6 9-1Z" fill="${GOLD}" stroke="${INK}" stroke-width="2"/>`,
  /** One top runs into another one, which cracks. */
  bump: top(38, 66, '#ff6a2b') + top(86, 66, SKY) + way('M6 44h14M4 62h12M6 80h14', INK) + `<path d="M84 50l-5 9 7 4-5 10" fill="none" stroke="${WHITE}" stroke-width="3.500" stroke-linejoin="round"/><path d="M62 30l3 9 9-3-5 8 8 5-9 2 2 9-8-6-7 6 1-9-9-2 8-5-5-8 9 3Z" fill="${GOLD}" stroke="${INK}" stroke-width="2"/>`,
  sides: phone(59, 59) + way('M34 59H8M18 49 7 59l11 10') + way('M84 59h26M100 49l11 10-11 10'),
  tilt: phone(59, 64, 28) + way('M30 34A42 42 0 0 1 88 30M78 22l11 8-9 10'),
  /** Lower it, then up. */
  gather: phone(30, 44) + way('M30 78v26M20 94l10 11 10-11', INK) + phone(88, 74) + way('M88 40V12M78 22 88 11l10 11'),
  fire: ball(38, 66, 20, GOLD) + `<text x="38" y="73" text-anchor="middle" font-size="20" font-weight="900" fill="${INK}">x2</text><path d="M88 20c14 18 22 28 22 46a22 22 0 0 1-44 0c0-10 6-14 8-22 6 4 8 8 9 13 7-10 8-22 5-37Z" fill="${RED}"/><path d="M88 58c7 9 10 13 10 19a10 10 0 0 1-20 0c0-6 5-9 10-19Z" fill="${GOLD}"/>`,
  push: phone(30, 60, 90) + way('M64 60h40M91 46l14 14-14 14'),
  /** Upright. */
  guard: phone(59, 62, 0, 1.3) + `<path d="M22 28Q8 60 22 94M96 28Q110 60 96 94" fill="none" stroke="${GREEN}" stroke-width="6" stroke-linecap="round"/>`,
  /** Turn with it. */
  aim: phone(59, 78) + way('M24 50A46 46 0 0 1 94 50M24 34v17h17M94 34v17H77') + `<path d="M59 40V8" stroke="${INK}" stroke-width="3" stroke-dasharray="5 5"/>`,
  /** Back until the bar is at the line, then through. */
  club: bar(12, 14, 94, 0.62, GREEN) + `<path d="M71 8v25" stroke="${RED}" stroke-width="4"/>` + phone(59, 78, 40, 0.9) + way('M92 98A46 46 0 0 1 22 88M20 104l1-17 16 5'),
  circles: phone(59, 59, 0, 0.8) + way('M59 12A47 47 0 1 1 18 36M14 54l3-19 18 7'),
  cards: `<rect x="6" y="22" width="30" height="42" rx="5" fill="${WHITE}" stroke="${INK}" stroke-width="2.500"/><rect x="82" y="22" width="30" height="42" rx="5" fill="${WHITE}" stroke="${INK}" stroke-width="2.500"/><rect x="42" y="14" width="34" height="50" rx="5" fill="${GOLD}" stroke="${INK}" stroke-width="3"/>` + sign(24, 92, 'left') + sign(59, 92, 'down') + sign(94, 92, 'right'),
  special: bar(12, 14, 94, 1, '#ff7a1a') + phone(59, 84, 0, 0.95) + way('M59 52V36M49 45l10-10 10 10') + `<path d="M30 70q-7 14 0 28M88 70q7 14 0 28" fill="none" stroke="${RED}" stroke-width="4" stroke-linecap="round"/>`,
  /** The row with its gold head; the one that is hit, and all behind it. */
  marbles: `<path d="M12 78H108" stroke="${INK}" stroke-width="3" stroke-dasharray="2 6"/>` + [0, 1, 2, 3, 4].map((i) => ball(20 + i * 20, 78, 8.5, ['#ffd21f', '#2fbf63', '#ff5f93', '#8a4fd8', '#19b8c4'][i])).join('') + ball(60, 46, 10, '#ff6a2b') + dots('M14 22Q40 6 56 34') + `<path d="M52 94v8h56v-8" fill="none" stroke="${RED}" stroke-width="5" stroke-linecap="round" stroke-linejoin="round"/>`,
  /** A finger that pulls a string down, and the phone that turns. */
  pull: big() + `<path d="M32 32 59 76 86 32" fill="none" stroke="${RED}" stroke-width="5" stroke-linejoin="round"/>` + thumb(59, 76) + way('M20 74A50 50 0 0 1 14 44M6 54l8-11 9 9') + way('M98 74A50 50 0 0 0 104 44M112 54l-8-11-9 9'),
  /** One's own runs into another one's, and what that one had won comes over. */
  steal: ball(30, 84, 13, '#ff6a2b') + way('M6 96 14 92M4 82h9', INK) + ball(60, 72, 13, SKY) + `<circle cx="84" cy="34" r="20" fill="${SKY}" stroke="${WHITE}" stroke-width="5"/><text x="84" y="42" text-anchor="middle" font-size="24" font-weight="900" fill="${WHITE}">4</text>` + way('M62 26Q36 22 30 54M21 46l9 11 10-10'),
  /** A rope with its flag, and a phone that is pulled back along it. */
  rope: `<path d="M4 34H114" stroke="#a9672f" stroke-width="8" stroke-linecap="round"/><path d="M4 34H114" stroke="#d9ad6a" stroke-width="3.500" stroke-dasharray="5 6"/><path d="M76 34v30l-8-7-8 7V34Z" fill="${RED}" stroke="${INK}" stroke-width="2.500"/>` + ring(92, 84, 15, true) + phone(40, 80, -18, 0.95) + way('M24 104H4M13 95l-9 9 9 9'),
  /** A goal with a keeper who goes one way, and the ball the other. */
  fool: `<path d="M10 92V26H108V92" fill="none" stroke="${WHITE}" stroke-width="7" stroke-linejoin="round"/><path d="M10 92V26H108V92" fill="none" stroke="${INK}" stroke-width="2" stroke-linejoin="round"/>` + `<circle cx="34" cy="48" r="9" fill="#e9b48a" stroke="${INK}" stroke-width="2.500"/><path d="M42 54 66 72" stroke="${SKY}" stroke-width="13" stroke-linecap="round"/><path d="M28 40 18 32M26 50 14 48" stroke="#e9b48a" stroke-width="6" stroke-linecap="round"/>` + ring(90, 46, 13, true) + dots('M59 112Q84 92 90 62') + ball(59, 108, 8, WHITE),
  /** The ball on its way into the corner, and the phone that is swung there. */
  dive: `<path d="M10 62V14H108V62" fill="none" stroke="${WHITE}" stroke-width="7" stroke-linejoin="round"/><path d="M10 62V14H108V62" fill="none" stroke="${INK}" stroke-width="2" stroke-linejoin="round"/>` + ring(90, 36, 15, true) + ball(90, 36, 8, WHITE) + phone(36, 90, 20, 0.85) + way('M60 92h42M90 80l13 12-13 12'),
  /** A phone that is pumped up and down, and somebody who runs for a base. */
  run: phone(28, 70, 0, 0.8) + way('M52 38V102M43 48l9-11 9 11M43 92l9 11 9-11') + `<circle cx="86" cy="34" r="9" fill="#e9b48a" stroke="${INK}" stroke-width="2.500"/><path d="M84 46 78 70" stroke="${SKY}" stroke-width="13" stroke-linecap="round"/><path d="M78 74 92 84 88 100M76 74 66 90 52 92M84 50 98 60 108 52M82 50 70 58" fill="none" stroke="#e9b48a" stroke-width="6" stroke-linecap="round" stroke-linejoin="round"/><path d="M96 108H116" stroke="${WHITE}" stroke-width="8" stroke-linecap="round"/>`,
  /** Home plate, a good ball over it, and a bad one beside it. */
  plate: `<path d="M34 84H70V98L52 110 34 98Z" fill="${WHITE}" stroke="${INK}" stroke-width="3" stroke-linejoin="round"/>` + dots('M52 10V46') + ring(52, 58, 15, true) + ball(52, 58, 8, WHITE) + dots('M62 8Q96 22 98 50') + ball(98, 62, 8, WHITE) + `<path d="M86 50l24 24M110 50 86 74" stroke="${RED}" stroke-width="5" stroke-linecap="round"/>`,
  /** A phone that lies flat with a marble on it, and how it is tilted. */
  spoon: `<path d="M26 76 46 44H98L86 76Z" fill="${INK}" stroke="${INK}" stroke-width="5" stroke-linejoin="round"/><path d="M34 71 49 49H90L81 71Z" fill="${GOLD}"/>` + ball(64, 58, 9, '#ff6a2b') + way('M14 92A52 26 0 0 0 100 92M20 104 13 91l15-1M94 104l7-13-15-1') + dots('M64 16V40'),
  /** It has fallen, and one goes back with it. */
  dropped: `<path d="M8 96H112" stroke="${INK}" stroke-width="4" stroke-linecap="round"/><ellipse cx="88" cy="38" rx="20" ry="8" fill="#dfe5ea" stroke="${INK}" stroke-width="3"/><path d="M70 36 44 28" stroke="${INK}" stroke-width="6" stroke-linecap="round"/>` + dots('M102 46Q112 62 104 84') + ball(102, 88, 7, '#ff6a2b') + way('M84 78Q50 60 22 78M32 66 20 79l17 5') + `<path d="M14 84V104" stroke="${RED}" stroke-width="5" stroke-linecap="round"/>`,
  cue: `<path d="M6 92 74 52" stroke="#8a5a2b" stroke-width="7" stroke-linecap="round"/><path d="M68 55.500 74 52" stroke="${SKY}" stroke-width="7" stroke-linecap="round"/>` + ball(90, 43, 12, WHITE) + way('M24 54 52 38M40 36l13 1-5 12'),
  whiteball: ball(59, 59, 30, WHITE) + `<circle cx="59" cy="42" r="6" fill="${RED}"/>` + sign(59, 14, 'up', 0.8) + sign(59, 104, 'down', 0.8) + sign(14, 59, 'left', 0.8) + sign(104, 59, 'right', 0.8),
} as const;
export type HowPicture = keyof typeof PICTURES;

/** A few words, and one or two short sentences to it, in both languages. */
export type Both = readonly [en: string, id: string];
export type HowStep = readonly [picture: HowPicture, title: Both, why: Both];

const at = (lang: Lang): 0 | 1 => (lang === 'id' ? 1 : 0);

export function howSteps(steps: readonly HowStep[], lang: Lang): HTMLElement {
  return el('div', 'guide-steps how-steps', '', steps.map(([picture, title, why], i) => {
    const pic = el('div', 'guide-pic');
    pic.innerHTML = `<svg viewBox="0 0 118 118" aria-hidden="true">${PICTURES[picture]}</svg>`; // our own
    return el('div', 'guide-step', '', [pic, el('div', 'guide-title', `${i + 1}. ${title[at(lang)]}`), el('p', 'guide-why', why[at(lang)])]);
  }));
}

/** The same over the lobby. `keys`: how it is played from the keyboard. `again`: the language was changed. */
export function howCard(t: Tongue, o: { steps: readonly HowStep[]; keys?: string | undefined; again(): void; closed(): void }): OverCard & { toLang(): void } {
  const other = switcher(t, o.again);
  other.say();
  const card = overCard(t, t.say('howTo'), [el('div', 'guide-body', '', [howSteps(o.steps, t.lang)]), ...(o.keys ? [el('div', 'guide-keys', `${t.say('onKeys')} ${o.keys}`)] : [])], o.closed, [other.root]);
  card.root.className += ' items-over how-over';
  return { ...card, get isOpen() { return card.isOpen; }, toLang: () => other.root.focus() };
}
