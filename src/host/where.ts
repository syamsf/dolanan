/** Where this page runs. `open`: anyone may start a game; `keeps`: matches are stored, without anyone's name. */
export interface Where { site: boolean; open: boolean; keeps: boolean }

/** The public site says so in the page itself (server/site.ts), so that it is known before there is a line. `data`: of the `html` element. */
export const whereIs = (data: Readonly<Record<string, string | undefined>>): Where => ({ site: data.site !== undefined, open: data.site === 'open', keeps: data.keeps === 'yes' });
