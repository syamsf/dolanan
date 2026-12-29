import { reducedMotion } from '../motion.ts';
import { CLIPS, GUIDE_SIZE, KIND, PAINT, type ClipId, type GuideStep, type Prim } from './clips.ts';

const COLOURS: Record<number, string> = {
  [PAINT.ink]: '#1d2b45', [PAINT.shirt]: '#1c6ad6', [PAINT.skin]: '#d99a6c', [PAINT.phone]: '#1d2b45',
  [PAINT.screen]: '#7fd4ff', [PAINT.ghost]: '#8b99ad', [PAINT.hit]: '#d1430b', [PAINT.lens]: '#8b99ad',
};
/** Rounds of one picture before the next. */
const ROUNDS = 2;

export function drawPrims(g: CanvasRenderingContext2D, prims: readonly Prim[], colours = COLOURS): void {
  g.lineCap = g.lineJoin = 'round';
  for (const [kind, paint, alpha, width, ...at] of prims) {
    if (alpha <= 0) continue;
    g.globalAlpha = alpha;
    g.fillStyle = g.strokeStyle = colours[paint]!;
    g.lineWidth = width;
    g.beginPath();
    if (kind === KIND.dot) g.arc(at[0]!, at[1]!, at[2]!, 0, Math.PI * 2);
    else for (let i = 0; i < at.length; i += 2) g.lineTo(at[i]!, at[i + 1]!);
    if (kind === KIND.line) {
      g.stroke();
      continue;
    }
    g.closePath();
    g.fill();
    if (width > 0) g.stroke();
  }
  g.globalAlpha = 1;
}

/** Draws a clip at `t`, 0..1, as large as the canvas needs it. */
export function drawClip(canvas: HTMLCanvasElement, id: ClipId, t: number, colours = COLOURS): void {
  const g = canvas.getContext('2d');
  if (!g) return;
  const k = Math.min(3, devicePixelRatio || 1) * 1.2;
  const w = Math.round(GUIDE_SIZE.w * k);
  if (canvas.width !== w) {
    canvas.width = w;
    canvas.height = Math.round(GUIDE_SIZE.h * k);
  }
  g.setTransform(k, 0, 0, k, 0, 0);
  g.clearRect(0, 0, GUIDE_SIZE.w, GUIDE_SIZE.h);
  drawPrims(g, CLIPS[id].at(t), colours);
}

/** `texts`: of each step, in the language of the page; `title` and `mirror` stand above and below. */
export interface GuideWords { title: string; mirror: string; texts: readonly string[] }

/** How to hold the phone, in moving pictures. They end when they are taken off the page, and begin anew when they are `set` once more. */
export function guideView(): { root: HTMLElement; set(steps: readonly GuideStep[], words: GuideWords): void } {
  const root = document.createElement('div');
  root.className = 'guide';
  const title = document.createElement('div');
  title.className = 'field-title';
  const canvas = document.createElement('canvas');
  canvas.setAttribute('aria-hidden', 'true');
  const text = document.createElement('p');
  const left = document.createElement('small');
  root.append(title, canvas, text, left);
  let steps: readonly GuideStep[] = [];
  let texts: readonly string[] = [];
  let index = 0;
  let from = 0;
  let frame = 0;

  let shown = false;
  let runs = false;
  let drawn = '';

  function tick(now: number): void {
    if (shown && !root.isConnected) { // taken off the page: until it is set again
      runs = shown = false;
      return;
    }
    frame = requestAnimationFrame(tick);
    shown = root.isConnected;
    if (!canvas.offsetParent) return; // not on the page yet, or no room for it
    const still = reducedMotion();
    let step = steps[index]!;
    if (now - from >= CLIPS[step.clip].ms * ROUNDS) {
      index = (index + 1) % steps.length;
      from = now;
      step = steps[index]!;
    }
    const say = texts[index] ?? step.text;
    if (text.textContent !== say) text.textContent = say;
    const t = still ? CLIPS[step.clip].best : ((now - from) / CLIPS[step.clip].ms) % 1;
    const next = `${step.clip} ${t} ${devicePixelRatio}`;
    if (next !== drawn) drawClip(canvas, step.clip, t);
    drawn = next;
  }

  return {
    root,
    set(next, words) {
      title.textContent = words.title;
      left.textContent = words.mirror;
      texts = words.texts;
      if (next === steps && runs) return;
      steps = next;
      index = 0;
      from = performance.now();
      root.hidden = steps.length === 0;
      cancelAnimationFrame(frame);
      runs = steps.length > 0;
      if (runs) frame = requestAnimationFrame(tick);
    },
  };
}
