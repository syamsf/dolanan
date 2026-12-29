/** Where the pictures of the games are (src/games/<id>/tile.jpg and panel.jpg). Only a page can ask for them this way, and nothing is fetched by it. */
const ALL = import.meta.glob<string>('../games/*/{tile,panel}.jpg', { eager: true, query: '?url', import: 'default' });

/** `tile`: for the wall. `panel`: larger. Null when the game has none. */
export const pictureOf = (id: string, size: 'tile' | 'panel'): string | null => ALL[`../games/${id}/${size}.jpg`] ?? null;
