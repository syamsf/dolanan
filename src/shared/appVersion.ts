/** Whether the app on a phone is that version or newer. One that does not say is an old one. */
export function appAtLeast(app: string | undefined, major: number, minor: number): boolean {
  const [, a, b] = /^(\d+)\.(\d+)/.exec(app ?? '') ?? [];
  return a !== undefined && (Number(a) > major || (Number(a) === major && Number(b) >= minor));
}
