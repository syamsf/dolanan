import { onDemand } from '../../core/lazy.ts';

/** `cfg.length` is the number of points to win. */
export const volley = onDemand({
  id: 'volley',
  name: 'Volleyball',
  kind: 'sports',
  line: 'By the sea: receive, set, jump and spike.',
  indonesian: {
    name: 'Voli', line: 'Di tepi laut: terima, umpan, lompat, smes.', keys: 'panah atas menerima, mengumpan, dan melompat; lalu bawah atau samping untuk smes',
    guide: ['Angkat HP untuk melambungkan, menerima, dan mengumpan. Ayun lagi untuk memukul servis.', 'Pemainmu melompat untuk smes: ayun ke bawah saat lingkaran hijau. Angkat untuk memblok.'],
  },
  lengths: [{ value: 5, label: 'To 5' }, { value: 7, label: 'To 7' }, { value: 11, label: 'To 11' }],
  defaultLength: 5,
  lengthTitle: 'Points',
  serve: 'swing',
  soloPair: true,
  moves: { how: ['Lift to receive and set. Swing down to spike. Lift to block.', 'Angkat untuk menerima dan mengumpan. Ayun ke bawah untuk smes. Angkat untuk memblok.'] },
  keys: 'up receives, sets and jumps; then down or sideways to spike',
  guide: [
    { clip: 'forehand', text: 'Lift the phone to toss, to receive and to set. Swing again to hit a serve.' },
    { clip: 'overhead', text: 'Your player jumps for a spike: swing down when the ring is green. Lift to block theirs.' },
  ],
  howTo: [
    ['ring', ['Lift when it is green', 'Angkat saat hijau'], ['Lift the phone to receive the ball, and to set it for your partner.', 'Angkat HP untuk menerima bola, dan untuk mengumpan ke rekanmu.']],
    ['heights', ['Spike with a swing down', 'Smes: ayun ke bawah'], ['Your player jumps alone. Swing down when the ring is green, or to a side.', 'Pemainmu melompat sendiri. Ayun ke bawah saat lingkaran hijau, atau ke samping.']],
    ['block', ['Block at the net', 'Blok di net'], ['When they spike, a ring stands over the net. Lift when it is green.', 'Saat lawan smes, ada lingkaran di atas net. Angkat saat hijau.']],
  ],
}, () => import('./play.ts'));
