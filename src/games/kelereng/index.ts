import { onDemand } from '../../core/lazy.ts';
import { PLAYER_COLORS } from '../../core/render/player.ts';

/** `cfg.length` is the number of rounds. */
export const kelereng = onDemand({
  id: 'kelereng',
  name: 'Kelereng',
  kind: 'traditional',
  line: 'Hit the row of marbles, and keep what you win.',
  indonesian: {
    name: 'Kelereng', line: 'Kenai barisan kelereng, dan jaga hasilmu.', keys: 'kiri dan kanan membidik, tahan Spasi lalu lepas untuk melempar; A dan D geser di garis, atau pindah ke sasaran berikutnya',
    guide: ['Pegang HP tegak, punggungnya menghadap layar. Taruh jari di titik, putar HP untuk membidik, dan geser jari ke bawah: makin jauh ditarik, makin jauh lemparannya.', 'Angkat jari untuk melempar. Kalau batal, geser kembali ke titik dulu, baru angkat.'],
  },
  lengths: [{ value: 1, label: '1 round' }, { value: 3, label: '3 rounds' }, { value: 5, label: '5 rounds' }],
  defaultLength: 3,
  lengthTitle: 'Rounds',
  serve: 'swing',
  each: true,
  full: true,
  whole: true,
  colors: PLAYER_COLORS,
  moves: { how: ['Finger on the dot, turn the phone to aim, slide down, and lift to throw.', 'Jari di titik, putar HP untuk membidik, geser ke bawah, lalu angkat untuk melempar.'], leans: true },
  keys: 'left and right aim, hold Space and let go to throw; A and D step along the line, or jump to the next target',
  guide: [
    { clip: 'bow', text: 'Hold the phone upright, its back to the screen. Put a finger on the dot, turn with the phone to aim, and slide the finger down: the further, the longer the throw.' },
    { clip: 'bow', text: 'Lift the finger to throw. Changed your mind? Slide back up to the dot first, then lift.' },
  ],
  howTo: [
    ['marbles', ['Hit the row', 'Kenai barisan'], ['You win the marble you hit and all behind it, down to the tail. On the first throw not the head, or you throw again.', 'Kamu dapat kelereng yang kena sampai ekor. Di lemparan pertama jangan kena kepala, nanti diulang.']],
    ['pull', ['Pull back and let go', 'Tarik, lalu lepas'], ['Finger on the dot, turn the phone to aim, slide down for a longer throw, and lift. The circle shows where it lands.', 'Jari di titik, putar HP untuk membidik, geser ke bawah supaya lebih jauh, lalu angkat. Lingkaran menunjukkan tempat jatuhnya.']],
    ['steal', ['Steal it all', 'Sikat semuanya'], ['Once you have won something, hit a player: all they just won is yours. What you win is safe only at your next turn.', 'Kalau sudah dapat kelereng, tembak pemain lain: hasilnya jadi milikmu. Hasilmu baru aman di giliran berikutnya.']],
  ],
}, () => import('./play.ts'));
