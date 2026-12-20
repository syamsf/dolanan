import type { CalDemo } from '../calibration.ts';
import { LOOP_MS, aimAngleDeg, contactT, demoPose, type P2 } from './pose.ts';

/**
 * The calibration panel's swing demo: a figure seen from behind swinging the step's motion on a
 * loop, with a fading trail of the racket head, a dot at contact (plus speed lines for a hard swing)
 * and, on aim steps, a small top view of the court with an arrow. Original line art.
 */

const SVG_NS = 'http://www.w3.org/2000/svg';
const W = 177;
const H = 200;
/** Pixels per figure unit; figure x -0.75..0.75 and y -0.14..1.55 fill the box. */
const SCALE = 118;
/** Trail segments, and the loop fraction between their points. */
const TRAIL = 12;
const TRAIL_STEP = 0.015;
const INK = '#f4f6fb';
const ACCENT = '#e8ff3a';

const px = (p: P2): { x: number; y: number } => ({ x: (p.x + 0.75) * SCALE, y: (1.55 - p.y) * SCALE });

function svg<K extends keyof SVGElementTagNameMap>(tag: K, attrs: Record<string, string | number>, parent?: Element): SVGElementTagNameMap[K] {
  const node = document.createElementNS(SVG_NS, tag);
  for (const [k, v] of Object.entries(attrs)) node.setAttribute(k, String(v));
  parent?.appendChild(node);
  return node;
}

function setLine(l: SVGLineElement, a: P2, b: P2): void {
  const p = px(a);
  const q = px(b);
  l.setAttribute('x1', p.x.toFixed(1));
  l.setAttribute('y1', p.y.toFixed(1));
  l.setAttribute('x2', q.x.toFixed(1));
  l.setAttribute('y2', q.y.toFixed(1));
}

const sameDemo = (a: CalDemo | null, b: CalDemo | null): boolean =>
  a === b || (!!a && !!b && a.motion === b.motion && a.side === b.side && a.pace === b.pace && a.aim === b.aim);

const reducedMotion = (): boolean =>
  typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches;

export function demoView(): { root: HTMLElement; set(demo: CalDemo | null): void; dispose(): void } {
  const root = document.createElement('div');
  root.className = 'cal-demo';
  root.hidden = true;

  // ---- the figure ----
  const fig = svg('svg', { viewBox: `0 0 ${W} ${H}`, width: W, height: H, class: 'cal-demo-figure', 'aria-hidden': 'true' });
  const body = { stroke: INK, 'stroke-width': 5, 'stroke-linecap': 'round', fill: 'none' };
  const ground = svg('line', { stroke: INK, 'stroke-width': 2, opacity: 0.35 }, fig);
  setLine(ground, { x: -0.5, y: -0.02 }, { x: 0.5, y: -0.02 });
  const legL = svg('line', body, fig);
  const legR = svg('line', body, fig);
  setLine(legL, { x: -0.06, y: 0.5 }, { x: -0.12, y: 0 });
  setLine(legR, { x: 0.06, y: 0.5 }, { x: 0.12, y: 0 });
  const torso = svg('line', { ...body, 'stroke-width': 9 }, fig);
  setLine(torso, { x: 0, y: 0.8 }, { x: 0, y: 0.5 });
  const shoulders = svg('line', body, fig);
  setLine(shoulders, { x: -0.12, y: 0.8 }, { x: 0.12, y: 0.8 });
  const headC = px({ x: 0, y: 0.91 });
  svg('circle', { cx: headC.x, cy: headC.y, r: 0.085 * SCALE, fill: INK }, fig);
  const leftUpper = svg('line', body, fig);
  const leftFore = svg('line', body, fig);

  const trail: SVGLineElement[] = [];
  for (let i = 0; i < TRAIL; i++) trail.push(svg('line', { stroke: ACCENT, 'stroke-width': 4, 'stroke-linecap': 'round' }, fig));
  const speed: SVGLineElement[] = [];
  for (let i = 0; i < 3; i++) speed.push(svg('line', { stroke: ACCENT, 'stroke-width': 2, 'stroke-linecap': 'round' }, fig));
  const dot = svg('circle', { r: 6, fill: ACCENT }, fig);

  const upper = svg('line', body, fig);
  const fore = svg('line', body, fig);
  const handle = svg('line', { stroke: INK, 'stroke-width': 3, 'stroke-linecap': 'round' }, fig);
  const face = svg('ellipse', { rx: 0.075 * SCALE, ry: 0.05 * SCALE, stroke: INK, 'stroke-width': 3, fill: 'rgba(244,246,251,0.15)' }, fig);

  // ---- the aim inset: a top view of the court, the player at the bottom ----
  const inset = svg('svg', { viewBox: '0 0 60 80', width: 60, height: 80, class: 'cal-demo-aim', 'aria-hidden': 'true' });
  svg('rect', { x: 6, y: 4, width: 48, height: 72, stroke: INK, 'stroke-width': 1.5, fill: 'none', opacity: 0.6 }, inset);
  svg('line', { x1: 6, y1: 40, x2: 54, y2: 40, stroke: INK, 'stroke-width': 2, opacity: 0.8 }, inset);
  svg('circle', { cx: 30, cy: 70, r: 3.5, fill: INK }, inset);
  const arrow = svg('g', {}, inset);
  svg('line', { x1: 30, y1: 66, x2: 30, y2: 16, stroke: ACCENT, 'stroke-width': 3, 'stroke-linecap': 'round' }, arrow);
  svg('path', { d: 'M30 10 L24 20 L36 20 Z', fill: ACCENT }, arrow);

  root.append(fig, inset);

  let demo: CalDemo | null = null;
  let start = 0;
  let frame = 0;

  function draw(f: number, still: boolean): void {
    if (!demo) return;
    const pose = demoPose(demo, f);
    setLine(upper, pose.shoulder, pose.elbow);
    setLine(fore, pose.elbow, pose.hand);
    setLine(handle, pose.hand, pose.head);
    const h = px(pose.head);
    const angle = (Math.atan2(-(pose.head.y - pose.hand.y), pose.head.x - pose.hand.x) * 180) / Math.PI;
    face.setAttribute('cx', h.x.toFixed(1));
    face.setAttribute('cy', h.y.toFixed(1));
    face.setAttribute('transform', `rotate(${angle.toFixed(1)} ${h.x.toFixed(1)} ${h.y.toFixed(1)})`);

    // The left arm rests, except that a serve tosses with it through the wind-up.
    const toss = demo.motion === 'toss-serve' && pose.phase === 'windup';
    const lift = toss ? Math.sin(Math.PI * (f / contactT(demo.motion))) : 0;
    const lHand = { x: -0.19 + 0.08 * lift, y: 0.5 + 0.7 * lift };
    const lElbow = { x: -0.17 + 0.02 * lift, y: 0.65 + 0.35 * lift };
    setLine(leftUpper, { x: -0.12, y: 0.8 }, lElbow);
    setLine(leftFore, lElbow, lHand);

    // The trail: where the racket head was over the last part of the swing, newest brightest. Sampled
    // from the pose rather than kept from past frames, so it is the same at any frame rate and it
    // shrinks away through the pause on its own.
    const points: P2[] = [];
    for (let i = TRAIL; i >= 0; i--) {
      const g = f - i * TRAIL_STEP;
      const q = demoPose(demo, g);
      if (q.phase === 'swing' && g >= 0) points.push(q.head);
    }
    trail.forEach((l, i) => {
      const a = points[points.length - 2 - i];
      const b = points[points.length - 1 - i];
      if (!a || !b) { l.setAttribute('opacity', '0'); return; }
      setLine(l, a, b);
      l.setAttribute('opacity', (0.7 * (1 - i / TRAIL)).toFixed(2));
    });

    // Contact: a dot from the moment of contact to the end of the loop, speed lines just after a hard hit.
    const ct = contactT(demo.motion);
    const hit = demoPose(demo, ct).head;
    const showDot = still || f >= ct;
    dot.setAttribute('opacity', showDot ? '1' : '0');
    if (showDot) {
      const c = px(hit);
      dot.setAttribute('cx', c.x.toFixed(1));
      dot.setAttribute('cy', c.y.toFixed(1));
    }
    const showSpeed = demo.pace === 'hard' && (still || (f >= ct && f < ct + 0.12));
    const before = demoPose(demo, ct - 0.02).head;
    const dx = hit.x - before.x;
    const dy = hit.y - before.y;
    const len = Math.hypot(dx, dy) || 1;
    const ux = dx / len;
    const uy = dy / len;
    speed.forEach((l, i) => {
      l.setAttribute('opacity', showSpeed ? '0.9' : '0');
      if (!showSpeed) return;
      const off = (i - 1) * 0.05;
      const back = 0.07 + (i === 1 ? 0.03 : 0);
      const ox = hit.x - uy * off;
      const oy = hit.y + ux * off;
      setLine(l, { x: ox - ux * (back + 0.12), y: oy - uy * (back + 0.12) }, { x: ox - ux * back, y: oy - uy * back });
    });
  }

  function tick(): void {
    if (!demo) return;
    const f = (((performance.now() - start) / LOOP_MS[demo.pace]) % 1 + 1) % 1;
    draw(f, false);
    frame = requestAnimationFrame(tick);
  }

  function stop(): void {
    if (frame) cancelAnimationFrame(frame);
    frame = 0;
  }

  function set(next: CalDemo | null): void {
    if (sameDemo(demo, next)) return;
    stop();
    demo = next;
    root.hidden = !next;
    if (!next) return;
    inset.style.display = next.aim ? '' : 'none';
    if (next.aim) arrow.setAttribute('transform', `rotate(${aimAngleDeg(next.aim)} 30 66)`);
    if (reducedMotion()) {
      draw(contactT(next.motion), true);
      return;
    }
    start = performance.now();
    tick();
  }

  return { root, set, dispose: () => { stop(); demo = null; } };
}
