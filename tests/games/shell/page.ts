import { vi } from 'vitest';

/** As much of a page as a scoreboard needs: elements with their text, classes and clicks. */
export class Box {
  className = '';
  hidden = false;
  tabIndex = 0;
  readonly attributes: Record<string, string> = {};
  readonly css: Record<string, string> = {};
  readonly style = { setProperty: (k: string, v: string): void => { this.css[k] = v; } };
  children: Box[] = [];
  blurred = 0;
  alt = '';
  value = '';
  private own = '';
  private readonly heard: Record<string, ((e: unknown) => void)[]> = {};
  constructor(readonly tag: string) {}
  private get classes(): string[] { return this.className.split(' ').filter(Boolean); }
  readonly classList = {
    toggle: (c: string, on: boolean): void => { this.className = [...this.classes.filter((x) => x !== c), ...(on ? [c] : [])].join(' '); },
    add: (c: string): void => { this.className = [...new Set([...this.classes, c])].join(' '); },
    contains: (c: string): boolean => this.classes.includes(c),
  };
  get textContent(): string { return this.own + this.children.map((c) => c.textContent).join(''); }
  set textContent(s: string) { this.own = s; this.children = []; }
  private parent: Box | null = null;
  private adopt(kids: Box[]): Box[] { for (const k of kids) k.parent = this; return kids; }
  append(...kids: Box[]): void { this.children.push(...this.adopt(kids)); }
  prepend(...kids: Box[]): void { this.children.unshift(...this.adopt(kids)); }
  replaceChildren(...kids: Box[]): void { this.own = ''; this.children = this.adopt(kids); }
  remove(): void { const { parent } = this; if (parent) parent.children = parent.children.filter((c) => c !== this); this.parent = null; }
  setAttribute(k: string, v: string): void { this.attributes[k] = v; }
  addEventListener(name: string, f: (e: unknown) => void): void { (this.heard[name] ??= []).push(f); }
  /** Nothing can be drawn here. */
  getContext(): null { return null; }
  blur(): void { this.blurred++; }
  focused = 0;
  focus(): void { this.focused++; Box.active = this; }
  static active: Box | null = null;
  scrolled = 0;
  scrollIntoView(): void { this.scrolled++; }
  scrollTop = 0;
  disabled = false;
  type = '';
  src = '';
  readOnly = false;
  inert = false;
  select(): void {}
  /** What is heard here is heard by none of the others, unless the test says so. */
  fire(name: string, e: object = {}): { prevented: boolean; stopped: boolean } {
    const did = { prevented: false, stopped: false };
    for (const f of this.heard[name] ?? []) f({ target: this, preventDefault: () => { did.prevented = true; }, stopPropagation: () => { did.stopped = true; }, ...e });
    return did;
  }
  click(): void { if (!this.disabled) for (const f of this.heard.click ?? []) f({ target: this, preventDefault: () => {} }); }

  all(cls: string): Box[] { return [...(this.classList.contains(cls) ? [this] : []), ...this.children.flatMap((c) => c.all(cls))]; }
  /** Every text in it, also what is hidden or only read aloud. */
  texts(): string[] { return [this.own, this.alt, this.attributes['aria-label'] ?? '', ...this.children.flatMap((c) => c.texts())].filter((t) => t !== ''); }
  /** The button that says this. */
  button(text: string): Box {
    const found = this.every().find((b) => b.tag === 'button' && b.textContent === text);
    if (!found) throw new Error(`no button says ${text}`);
    return found;
  }
  private every(): Box[] { return [this, ...this.children.flatMap((c) => c.every())]; }
  /** What can be read in the one with this class; null when it is hidden. */
  read(cls: string): string | null {
    const path = this.to(cls);
    if (!path) throw new Error(`nothing is called ${cls}`);
    return path.some((b) => b.hidden) ? null : path.at(-1)!.seen;
  }
  private get seen(): string { return this.hidden ? '' : this.own + this.children.map((c) => c.seen).join(''); }
  private to(cls: string): Box[] | null {
    if (this.classList.contains(cls)) return [this];
    for (const c of this.children) {
      const rest = c.to(cls);
      if (rest) return [this, ...rest];
    }
    return null;
  }
}
export const page = (): void => { vi.stubGlobal('document', { createElement: (tag: string) => new Box(tag), get activeElement() { return Box.active; } }); };
