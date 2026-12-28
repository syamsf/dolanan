import { WORDS, type Word } from './words.ts';

export type Lang = 'en' | 'id';
/** A sentence and its parts, in no language yet. A part that is a key of the words is put in as that word; one called `name` or `name2` never is: somebody may be called Solo. */
export interface Say { key: string; parts?: Readonly<Record<string, string | number>> }
export type Words = Readonly<Record<string, readonly [en: string, id: string]>>;

export const LANG_KEY = 'dolanan-lang';

const AT: Record<Lang, 0 | 1> = { en: 0, id: 1 };

/** 1,250 in English, 1.250 in Indonesian. */
export const number = (n: number, lang: Lang): string => n.toLocaleString(lang === 'id' ? 'id-ID' : 'en-GB');

export function tell(words: Words, { key, parts = {} }: Say, lang: Lang): string {
  const word = (k: string): string | null => (Object.hasOwn(words, k) ? words[k]![AT[lang]] : null);
  const text = word(key);
  if (text === null) throw new Error(`no words for "${key}"`);
  return text.replace(/\{(\w+)\}/g, (hole, name: string) => {
    const part = parts[name];
    return part === undefined ? hole : typeof part === 'number' ? number(part, lang) : (name === 'name' || name === 'name2' ? null : word(part)) ?? part;
  });
}

/** The one that was kept, else the browser's own if it is one of ours, else English. */
export const firstLang = (kept: string | null, browser: string): Lang =>
  kept === 'en' || kept === 'id' ? kept : /^id\b/i.test(browser) ? 'id' : 'en';

/** What a screen speaks. */
export class Tongue {
  private readonly told: (() => void)[] = [];
  constructor(public lang: Lang) {}

  set(l: Lang): void {
    if (l === this.lang) return;
    this.lang = l;
    for (const f of this.told) f();
  }

  onChange(f: () => void): void {
    this.told.push(f);
  }

  /** `more`: words of a game, or the names of all of them. */
  say(s: Say | Word, more: Words = {}): string {
    return tell({ ...WORDS, ...more }, typeof s === 'string' ? { key: s } : s, this.lang);
  }
}

/** What was picked on this page: it holds, whether it can be kept or not. */
let picked: Lang | null = null;

/** The language of this screen. Just touching localStorage can throw. */
export function loadLang(): Lang {
  if (picked) return picked;
  let kept: string | null = null;
  try {
    kept = localStorage.getItem(LANG_KEY);
  } catch {
    // Storage is blocked: then it is the browser's.
  }
  return firstLang(kept, navigator.language);
}

export function saveLang(l: Lang): void {
  if (picked === l) return;
  picked = l;
  ours?.set(l);
  try {
    localStorage.setItem(LANG_KEY, l);
  } catch {
    // Storage is blocked or full: it still holds until the page is closed.
  }
}

let ours: Tongue | null = null;

/** The one of this page: a game's own board changes the same one, by saveLang. */
export function tongue(): Tongue {
  if (ours) return ours;
  const t = ours = new Tongue(loadLang());
  t.onChange(() => saveLang(t.lang));
  return t;
}
