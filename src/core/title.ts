import { wordmarkHtml } from '../shared/logo.ts';
import { tongue, type Tongue } from './lang.ts';
import { appLink, button, el, githubLink, keptLink, switcher } from './ui.ts';

/** The name with its pinwheel. */
export function wordmark(tag: 'h1' | 'div' = 'div'): HTMLElement {
  const name = el(tag, 'wordmark');
  name.ariaLabel = 'Dolanan';
  name.innerHTML = wordmarkHtml(); // our own constant, nothing from outside
  return name;
}

/**
 * The first thing one sees: a game, and a band below it. `kept`: on the public site, which has a page about what it keeps.
 * `phone`: this is opened on one, where nothing can be played.
 */
export function titleView(onStart: () => void, o: { kept?: boolean; phone?: boolean } = {}, t: Tongue = tongue()): HTMLElement {
  const line = el('p', 'front-line');
  const start = button('', onStart, 'front-go');
  const app = appLink('front-link');
  const github = githubLink(true);
  const more = keptLink(t);
  more.className = 'front-link';
  const other = switcher(t, draw);
  function draw(): void {
    line.textContent = t.say(o.phone ? 'needsScreen' : 'tagline');
    if (!o.phone) start.textContent = t.say('start');
    app.say(t);
    github.say(t);
    more.textContent = t.say('whatKept');
    other.say();
  }
  draw();
  return el('div', 'front', '', [
    el('div', 'front-lang', '', [github.node, other.root]),
    el('div', 'band', '', [
      wordmark('h1'),
      el('div', 'front-words', '', [line, el('div', 'front-links', '', [app.node, ...(o.kept ? [more] : [])])]),
      ...(o.phone ? [] : [start]),
    ]),
  ]);
}
