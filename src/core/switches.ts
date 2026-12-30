/** What can be turned on and off, kept in this browser, and how each begins. */
const SWITCHES = {
  /** Tennis and badminton stand still for a person's swing that may be on its way (Reach.stands). Off: the game goes on, and a late hit is caught up with. */
  standStill: false,
  /** The pictures a second and everyone's ping, in a corner of the match. */
  showStats: true,
  /** A direct line to the screens of friends (host/screenLines.ts), at either end. The computers then learn each other's address. */
  friendDirect: true,
  /** Where the line to the public site wobbles, a trickle of words that may keep a laptop's Wi-Fi from dozing (core/keepAwake.ts). */
  keepAwake: true,
  /** The help for a computer that draws without its graphics card has opened by itself once, and that for a weak one. */
  slowCard: false,
  slowMatch: false,
  /** ... and that for an unsteady connection. */
  lineTold: false,
} as const;
export type Switch = keyof typeof SWITCHES;
type Store = Pick<Storage, 'getItem' | 'setItem'>;

/** `store` is asked for late: just touching localStorage can throw. */
export function loadSwitch(store: () => Store, name: Switch): boolean {
  try {
    const kept = store().getItem(name);
    return kept === 'on' || (kept !== 'off' && SWITCHES[name]);
  } catch {
    return SWITCHES[name];
  }
}

export function saveSwitch(store: () => Store, name: Switch, on: boolean): void {
  try {
    store().setItem(name, on ? 'on' : 'off');
  } catch {
    // Storage is blocked or full: the setting still holds until the page is closed.
  }
}
