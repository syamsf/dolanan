import type { GuidePicture } from '../core/itemsCard.ts';

/** Where the pictures of the games are (src/games/<id>/tile.jpg and panel.jpg, and those of the guide to its items). Only a page can ask for them this way, and nothing is fetched by it. */
const ALL = import.meta.glob<string>('../games/*/{tile,panel,box,used,great}.jpg', { eager: true, query: '?url', import: 'default' });

/** `tile`: for the wall. `panel`: larger. The others: for the guide (core/itemsCard.ts). Null when the game has none. */
export const pictureOf = (id: string, which: 'tile' | 'panel' | GuidePicture): string | null => ALL[`../games/${id}/${which}.jpg`] ?? null;
