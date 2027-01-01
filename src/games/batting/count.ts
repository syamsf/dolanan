import { tongue } from '../../core/lang.ts';
import { el } from '../../core/ui.ts';
import type { Word } from '../../core/words.ts';
import type { BattingView } from './match.ts';
import { B } from './rules.ts';

/** How it stands: who is on a base, and how many strikes, balls and outs there are. */
export function createCount(): { root: HTMLElement; update(p: BattingView): void } {
  const diamond = el('span', 'batting-bases');
  diamond.innerHTML = '<svg viewBox="0 0 60 48" aria-hidden="true"><path d="M30 44 25 40V36H35V40Z" fill="#fff"/><rect x="-7" y="-7" width="14" height="14" transform="translate(47 24) rotate(45)"/><rect x="-7" y="-7" width="14" height="14" transform="translate(30 10) rotate(45)"/><rect x="-7" y="-7" width="14" height="14" transform="translate(13 24) rotate(45)"/></svg>';
  const rows = ([['btStrikes', B.strikes, 'strike'], ['btBalls', B.balls, 'ball'], ['btOuts', B.outs, 'out']] as const satisfies readonly (readonly [Word, number, string])[]).map(([word, of, kind]) => {
    const name = el('b');
    const dots = Array.from({ length: of - 1 }, () => el('i', kind));
    return { word, name, dots, root: el('p', '', '', [name, ...dots]) };
  });
  const root = el('div', 'batting-count', '', [diamond, el('div', '', '', rows.map((r) => r.root))]);
  let shown = '';
  return {
    root,
    update(p) {
      root.hidden = p.contest || p.phase === 'over';
      const on = [1, 2, 3].map((b) => p.runners.some((r) => !r.out && !r.home && Math.floor(r.at + 0.02) === b));
      const now = JSON.stringify([tongue().lang, on, p.strikes, p.balls, p.outs]);
      if (now === shown) return;
      shown = now;
      diamond.className = `batting-bases${on.map((x, i) => (x ? ` on${i + 1}` : '')).join('')}`;
      rows.forEach((r, k) => {
        r.name.textContent = tongue().say(r.word);
        r.dots.forEach((d, i) => { d.classList.toggle('lit', i < [p.strikes, p.balls, p.outs][k]!); });
      });
    },
  };
}
