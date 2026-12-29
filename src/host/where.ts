/** Where this page runs. `open`: anyone may start a game; `keeps`: matches are stored, without anyone's name. */
/** `helper`: the UDP port at which screens in two homes find each other; null for none. */
export interface Where { site: boolean; open: boolean; keeps: boolean; helper: number | null }

/** The public site says so in the page itself (server/site.ts), so that it is known before there is a line. `data`: of the `html` element. */
export const whereIs = (data: Readonly<Record<string, string | undefined>>): Where => ({ site: data.site !== undefined, open: data.site === 'open', keeps: data.keeps === 'yes', helper: data.helper !== undefined ? Number(data.helper) : null });

/** The same as an address, for the browser. It is at the site's own name. */
export const helperUrl = ({ helper }: Where, hostname: string): string | null => (helper === null ? null : `stun:${hostname}:${helper}`);

/** Whether a page is open on a phone, by what its browser says it is. Tablets, TVs and computers are screens to play on. */
export const onPhone = (userAgent: string): boolean => /\b(iPhone|iPod)\b/.test(userAgent) || (/\bAndroid\b/.test(userAgent) && /\bMobile\b/.test(userAgent));
