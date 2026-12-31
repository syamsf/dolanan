import { PLAYER_COLORS } from '../../core/render/player.ts';
import { el } from '../../core/ui.ts';
import { Course } from './course.ts';
import type { GolferView, GolfView } from './links.ts';
import { CLUB, defOf, ON, SEA, type Lie } from './rules.ts';

const MAP = 118;
const PAINT: Readonly<Record<Lie, string>> = { rough: '#5ca84a', fairway: '#84cb5c', fringe: '#76c256', green: '#b2eb84', tee: '#96d66c', bunker: '#f6e4b6', water: '#4fb0dc' };
const put = (o: Element, s: string): void => { if (o.textContent !== s) o.textContent = s; };

/** The land from above, small. */
function mapOf(c: Course): HTMLCanvasElement {
  const { x0, x1, z0, z1 } = c.box;
  const canvas = Object.assign(document.createElement('canvas'), { width: Math.round((MAP * (x1 - x0)) / (z1 - z0)), height: MAP });
  const g = canvas.getContext('2d');
  if (!g) return canvas;
  for (let j = 0; j < canvas.height; j++) {
    for (let i = 0; i < canvas.width; i++) {
      const [x, z] = [x0 + ((i + 0.5) / canvas.width) * (x1 - x0), z0 + ((j + 0.5) / canvas.height) * (z1 - z0)];
      g.fillStyle = PAINT[c.high(x, z) < SEA ? 'water' : c.lie(x, z)];
      g.fillRect(i, j, 1, 1);
    }
  }
  return canvas;
}

/** Beside the scoreboard: the hole, the wind, the map; and for each person who aims a bar with how hard it takes. */
export function createGolfPanel(): { root: HTMLElement; update(v: GolfView, names: ReadonlyMap<number, string>): void } {
  const [title, where, wind, arrow] = [el('b'), el('span'), el('em'), el('i')];
  const [map, dots, bars] = [el('div', 'golf-map'), el('div', 'golf-dots'), el('div', 'golf-bars')];
  arrow.innerHTML = '<svg viewBox="0 0 60 60" aria-hidden="true"><path d="M30 4l16 24H36v28H24V28H14z"/></svg>';
  const panel = el('div', 'golf-info', '', [title, where, el('div', 'golf-wind', '', [arrow, wind]), map]);
  let course = -1;
  let box: Course['box'] | null = null;
  let pin = { x: 0, z: 0 };
  let shape = '';
  let parts: { bar: HTMLElement; mark: HTMLElement; club: HTMLElement; name: HTMLElement; root: HTMLElement }[] = [];
  return {
    root: el('div', 'golf-panel', '', [panel, bars]),
    update(v, names) {
      if (course !== v.course) {
        course = v.course;
        const c = new Course(defOf(course));
        ({ box, pin } = c);
        map.replaceChildren(mapOf(c), dots);
      }
      panel.hidden = v.phase === 'over';
      const aims = v.golfers.filter((o) => o.person && o.aims);
      const lead = v.golfers.find((o) => o.slot === v.who) ?? aims[0] ?? v.golfers[0]!;
      put(title, v.way === 'holes' ? `Hole ${v.round + 1} \u00b7 Par ${defOf(v.course).par}` : `Ball ${v.round + 1} of ${v.rounds}`);
      put(where, v.way === 'holes' ? `Stroke ${lead.strokes + (v.phase === 'aim' || v.phase === 'show' ? 1 : 0)} \u00b7 ${ON[lead.lie].name} \u00b7 ${lead.left < 10 ? lead.left.toFixed(1) : Math.round(lead.left)} m` : `${Math.round(lead.left)} m to the pin`);
      const blows = Math.hypot(v.wind.x, v.wind.z);
      put(wind, `${blows.toFixed(1)} m/s`);
      arrow.style.transform = `rotate(${Math.atan2(v.wind.x, -v.wind.z) - (v.way === 'holes' ? lead.turn : 0)}rad)`;
      const at = (p: { x: number; z: number }, color: string): HTMLElement => {
        const o = el('i');
        o.style.left = `${((p.x - box!.x0) / (box!.x1 - box!.x0)) * 100}%`;
        o.style.top = `${((p.z - box!.z0) / (box!.z1 - box!.z0)) * 100}%`;
        o.style.background = color;
        return o;
      };
      dots.replaceChildren(at(pin, '#e0311f'), ...v.golfers.filter((o) => o.has && !o.in).map((o) => at(o.ball ?? o.at, PLAYER_COLORS[o.slot]!)));
      const now = JSON.stringify(aims.map((o) => o.slot));
      if (now !== shape) {
        shape = now;
        parts = aims.map((o) => {
          const [bar, mark, club, name] = [el('i'), el('u'), el('span'), el('b')];
          name.style.background = PLAYER_COLORS[o.slot]!;
          return { bar, mark, club, name, root: el('div', 'golf-bar', '', [name, el('div', 'golf-track', '', [bar, mark]), club]) };
        });
        bars.replaceChildren(...parts.map((p) => p.root));
      }
      aims.forEach((o, i) => {
        const p = parts[i]!;
        p.name.hidden = aims.length < 2;
        put(p.name, names.get(o.slot) ?? '');
        put(p.club, clubText(o));
        p.bar.style.width = `${Math.round(Math.min(1, o.power / o.most) * 1000) / 10}%`;
        p.bar.style.background = o.power > 1.01 ? '#e0311f' : '#f7a51d';
        p.mark.style.left = `${Math.round(Math.min(1, o.need / o.most) * 1000) / 10}%`;
      });
    },
  };
}
const clubText = (o: GolferView): string => `${CLUB[o.club].name}${o.back ? ', back spin' : ''}`;
