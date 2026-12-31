import { onDemand } from '../../core/lazy.ts';

/** `cfg.length` is the number of points to win. */
export const volley = onDemand({
  id: 'volley',
  name: 'Volleyball',
  kind: 'sports',
  line: 'By the sea: receive, set, jump and spike.',
  indonesian: {
    name: 'Voli', line: 'Di tepi laut: terima, umpan, lompat, smes.', keys: 'panah atas menerima, mengumpan, dan melompat; lalu bawah atau samping untuk smes',
    guide: ['Angkat HP untuk melambungkan, menerima, dan mengumpan. Ayun lagi untuk memukul servis.', 'Untuk smes: angkat untuk melompat, lalu ayun ke bawah. Angkat saat lawan smes untuk memblok.'],
  },
  lengths: [{ value: 5, label: 'To 5' }, { value: 7, label: 'To 7' }, { value: 11, label: 'To 11' }],
  defaultLength: 5,
  lengthTitle: 'Points',
  serve: 'swing',
  soloPair: true,
  moves: { how: ['Lift to receive and set. To spike: lift to jump, then swing down.', 'Angkat untuk menerima dan mengumpan. Untuk smes: angkat untuk melompat, lalu ayun ke bawah.'] },
  keys: 'up receives, sets and jumps; then down or sideways to spike',
  guide: [
    { clip: 'forehand', text: 'Lift the phone to toss, to receive and to set. Swing again to hit a serve.' },
    { clip: 'overhead', text: 'To spike, lift to jump, then swing down. Lift as they spike to block.' },
  ],
  howTo: [
    ['ring', ['Lift when it is yellow', 'Angkat saat kuning'], ['Lift the phone to receive the ball, and to set it for your partner.', 'Angkat HP untuk menerima bola, dan untuk mengumpan ke rekanmu.']],
    ['jump', ['Jump, then spike', 'Lompat, lalu smes'], ['Lift to jump. In the air swing down, or to a side.', 'Angkat untuk melompat. Di udara ayun ke bawah, atau ke samping.']],
    ['block', ['Block at the net', 'Blok di net'], ['When they spike, lift as the ring closes.', 'Saat lawan smes, angkat ketika lingkaran menutup.']],
  ],
}, () => import('./play.ts'));
