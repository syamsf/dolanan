export type Lang = 'en' | 'id';
/** A sentence and its parts, in no language yet. A part that is a key of the words is put in as that word. */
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
    return part === undefined ? hole : typeof part === 'number' ? number(part, lang) : word(part) ?? part;
  });
}

/** The one that was kept, else the browser's own if it is one of ours, else English. */
export const firstLang = (kept: string | null, browser: string): Lang =>
  kept === 'en' || kept === 'id' ? kept : /^id\b/i.test(browser) ? 'id' : 'en';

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
  picked = l;
  try {
    localStorage.setItem(LANG_KEY, l);
  } catch {
    // Storage is blocked or full: it still holds until the page is closed.
  }
}
