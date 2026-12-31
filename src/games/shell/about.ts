import type { Game } from '../../core/game.ts';
import type { GameParts } from '../../core/lazy.ts';

/** What the wall says of it: all that is there before it is picked. */
export const about: Omit<Game, keyof GameParts | 'code'> = {
  id: 'shell',
  name: 'Last Shell',
  kind: 'table',
  line: 'A dark game of chance. Not for children.',
  lengths: [],
  defaultLength: 1,
  serve: 'swing',
  quiet: true,
  warning: [
    'A dark game of chance about a shotgun, at the table of an invented puppet master. Players aim it at each other and at themselves. No wounds are shown. It is not for children.',
    'Permainan nasib yang kelam tentang senapan, di meja seorang dalang rekaan. Pemain mengarahkannya ke satu sama lain dan ke diri sendiri. Tidak ada luka yang ditampilkan. Bukan untuk anak-anak.',
  ],
  each: true,
  whole: true,
  special: { title: 'Play', off: 'Three rounds', on: 'Last round only', more: 'Challenge', friends: 'With the stall', solo: true },
  keys: 'arrows choose, Tab goes to the gun and back, Space uses a thing, hold it to shoot, Backspace puts back; two at one keyboard: A, D, W, Space and Q, and the arrows, Enter and Backspace',
  guide: [
    { clip: 'saw', text: 'To saw, hold it like the handle of a saw, its top end to the front, and move it forward and back.' },
    { clip: 'pump', text: 'After a shot, pull it back once and push it forward again: the empty shell flies out.' },
  ],
  indonesian: {
    name: 'Peluru Terakhir',
    line: 'Permainan nasib yang kelam. Bukan untuk anak-anak.',
    special: { title: 'Main', off: 'Tiga babak', on: 'Babak terakhir saja', more: 'Tantangan', friends: 'Dengan warung' },
    keys: 'panah untuk memilih, Tab ke senapan dan kembali, Spasi memakai barang, tahan untuk menembak, Backspace menaruh lagi; berdua di satu papan ketik: A, D, W, Spasi dan Q, serta panah, Enter dan Backspace',
    guide: [
      'Untuk menggergaji, pegang seperti gagang gergaji, ujung atasnya ke depan, lalu gerakkan maju mundur.',
      'Setelah menembak, tarik sekali ke belakang lalu dorong lagi ke depan: selongsongnya terlempar keluar.',
    ],
  },
};
