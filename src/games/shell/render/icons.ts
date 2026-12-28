import type { ItemKind } from '../rules.ts';

/** Each thing as a line drawing on a square of 24, the same as on the phone. */
export const ICONS: Record<ItemKind, string> = {
  magnifier: 'M10 4a6 6 0 1 1-.1 0M14.5 14.5 20 20',
  tea: 'M6 4h12l-2 17H8zM7 10h10M9.5 12.5h2.5v2.5H9.5zM13 15h2v2h-2z',
  matches: 'M4 9h16v10H4zM8 9V4M12 9V3M16 9V4',
  saw: 'M3 9h13l5 3v4h-5l-13-2zM5 14v2M8 14.5v2M11 15v2',
  bell: 'M12 4v2M7 16q1-1.500 1-5a4 4 0 0 1 8 0q0 3.500 1 5zM10.500 18.500a1.500 1.500 0 0 0 3 0',
  cuffs: 'M6 10.5a4.5 4.5 0 1 1-.1 0M18 10.5a4.5 4.5 0 1 1-.1 0M6.5 7.5l1.8-1.9M11 4.5h2M15.7 5.6l1.8 1.9',
  coin: 'M12 4a8 8 0 1 1-.1 0M9 12h6M12 9v6',
  card: 'M7 3h10v18H7zM12 7.5l2.7 4.5-2.7 4.5-2.7-4.5z',
  glove: 'M8.5 21v-4L4 12.5l1.8-1.8 2.7 2.3V5.5h2.7V11V3.5h2.7V11V5h2.7v7V8H19v8l-2 5z',
  remedy: 'M10 3h4v4.5l3.5 4V21h-11v-9.5l3.5-4zM6.5 14h11M10 17.5h4',
  mirror: 'M10 4a6.5 6.5 0 1 1-.1 0M14 16l5 5M7 9l3-2',
  cracker: 'M4 10h16v9H4zM8 10v9M12 10v9M16 10v9M12 10q0-4 4-4t3-3',
  driver: 'M14 4l6 6-5 4-5-5zM12 12l-8 8M4 20l1-3',
  shaker: 'M7 7h10l-1 14H8zM6 4h12v3H6zM10 11l3 2M10 16l4-2',
  spare: 'M8 9q0-5 4-6 4 1 4 6v8H8zM7 17h10v4H7zM19 4v6M16 7h6',
  oil: 'M10 3h4v4q4 2 4 6v8H6v-8q0-4 4-6zM6 14h12',
  dice: 'M4 4h16v16H4zM8 8h.01M16 16h.01M12 12h.01M16 8h.01M8 16h.01',
  bag: 'M6 9h12l2 12H4zM8 9V4q2-2 3 1v4M16 9V4q-2-2-3 1v4',
  carbon: 'M4 7h12v13H4zM8 7V4h12v13h-4M7 11h6M7 14h6',
  chili: 'M8 8h8v13H8zM9 4h6l1 4H8zM11 6h.01M13 6h.01M8 13h8',
  doll: 'M12 3a4 4 0 1 1-.1 0M8 12h8l1 6H7zM8 13l-4 3M16 13l4 3M10 18v3M14 18v3M11 7h.01M13 7h.01',
  chalk: 'M4 17L15 6l3 3L7 20zM4 17l-1 4 4-1M13 20h8',
};
