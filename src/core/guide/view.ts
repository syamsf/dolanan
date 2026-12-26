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

/** How to hold the phone, in moving pictures. They rest while they are not on the page. */
export function guideView(): { root: HTMLElement; set(steps: readonly GuideStep[]): void } {
  const root = document.createElement('div');
  root.className = 'guide';
  const title = document.createElement('div');
  title.className = 'field-title';
  title.textContent = 'How to hold your phone';
  const canvas = document.createElement('canvas');
  canvas.setAttribute('aria-hidden', 'true');
  const text = document.createElement('p');
  const left = document.createElement('small');
  left.textContent = 'Left-handed? Mirror it.';
  root.append(title, canvas, text, left);
  let steps: readonly GuideStep[] = [];
  let index = 0;
  let from = 0;
  let frame = 0;

  function draw(id: ClipId, t: number): void {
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
    drawPrims(g, CLIPS[id].at(t));
  }

  function tick(now: number): void {
    frame = requestAnimationFrame(tick);
    if (!root.isConnected) return;
    const still = reducedMotion();
    let step = steps[index]!;
    if (now - from >= CLIPS[step.clip].ms * ROUNDS) {
      index = (index + 1) % steps.length;
      from = now;
      step = steps[index]!;
    }
    if (text.textContent !== step.text) text.textContent = step.text;
    draw(step.clip, still ? CLIPS[step.clip].best : ((now - from) / CLIPS[step.clip].ms) % 1);
  }

  return {
    root,
    set(next) {
      if (next === steps) return;
      steps = next;
      index = 0;
      from = performance.now();
      root.hidden = steps.length === 0;
      cancelAnimationFrame(frame);
      if (steps.length > 0) frame = requestAnimationFrame(tick);
    },
  };
}
